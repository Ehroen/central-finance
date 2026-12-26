// Le service identite sans HTTP : premier lancement, connexion, sessions, membres.

import { createHash, randomBytes, randomUUID } from "node:crypto";
import type { Action } from "@cf/domain/actions";
import { SEED_DATA } from "@cf/domain/seed";
import type { Member } from "@cf/domain/types";
import { HttpError, dataFile, isPrivileged, requireAdmin, type Caller } from "@cf/service-kit";
import { getMeta, openDatabase, setMeta, type Db } from "@cf/service-kit/db";
import { MIGRATIONS } from "./migrations";
import { hashPassword, temporaryPassword, verifyPassword } from "./password";

export const SESSION_DAYS = 30;
const DAY = 24 * 3600 * 1000;
const MAX_FAILURES = 5;
const FAILURE_WINDOW = 15 * 60 * 1000;
const MIN_PASSWORD = 10;
const MAX_PASSWORD = 200;

export const openDb = (file = process.env.CF_IDENTITE_DB ?? dataFile("identite.db")): Db => openDatabase(file, MIGRATIONS);

/** Membres de l'ancienne base du noyau. demo : personne n'a encore rien saisi. */
export type LegacySource = () => Promise<{ members: Member[]; demo: boolean }>;

/** « a-choisir » : le compte admin existe, mais il reste à choisir foyer vide ou démonstration. */
export type Household = "a-choisir" | "pret";
export type Session = { memberId: string; role: Member["role"]; mustChangePassword: boolean };
export type Login = { memberId: string; email: string; mustChangePassword: boolean };

type UserRow = { id: number; member_id: string; email: string; password_hash: string; must_change_password: number };

const digest = (token: string) => createHash("sha256").update(token).digest("hex");

export class Identite {
  private ready: Promise<void> | null = null;
  /** Empreinte factice : un e-mail inconnu prend le même temps qu'un mauvais mot de passe. */
  private readonly decoy = hashPassword(randomUUID());

  constructor(
    private readonly conn: Db,
    private readonly legacy: LegacySource,
    private readonly now: () => number = Date.now,
  ) {}

  /** Au premier lancement, reprend les membres et leurs réglages depuis l'ancienne base. */
  private init(): Promise<void> {
    this.ready ??= (async () => {
      if (getMeta(this.conn, "initialized") === "1") return;
      const old = await this.legacy();
      this.conn.transaction(() => {
        for (const m of old.members) this.writeMember(cleanMember(m));
        this.setHousehold(old.members.length > 0 && !old.demo ? "pret" : "a-choisir");
        setMeta(this.conn, "initialized", "1");
      })();
    })().catch((err) => {
      this.ready = null;
      throw new HttpError(503, `Identité : reprise des membres impossible (${err instanceof Error ? err.message : err}).`);
    });
    return this.ready;
  }

  // ---------- Premier lancement ----------

  /** Faut-il créer le compte administrateur ? adminName : l'admin repris de l'ancienne base. */
  async setupState(): Promise<{ needed: boolean; adminName: string | null }> {
    await this.init();
    const needed = this.countUsers() === 0;
    return { needed, adminName: needed ? (this.loadMembers().find((m) => m.role === "admin")?.name ?? null) : null };
  }

  async setup(input: { name?: unknown; email?: unknown; password?: unknown }): Promise<string> {
    await this.init();
    const refuse = () => new HttpError(409, "Le compte administrateur existe déjà : connecte-toi.");
    if (this.countUsers() > 0) throw refuse();
    const name = cleanName(input.name);
    const email = cleanEmail(input.email);
    const hash = await hashPassword(cleanPassword(input.password));
    return this.conn.transaction(() => {
      if (this.countUsers() > 0) throw refuse(); // quelqu'un a été plus rapide pendant le hachage
      const old = this.loadMembers().find((m) => m.role === "admin");
      const member: Member = old ? { ...old, name } : { id: `membre-${randomUUID()}`, name, role: "admin", monthlyIncome: 0, idleThreshold: 2000, emergencyMonths: 3 };
      this.writeMember(member);
      const { lastInsertRowid } = this.conn.prepare("INSERT INTO users (member_id, email, password_hash) VALUES (?, ?, ?)").run(member.id, email, hash);
      return this.openSession(Number(lastInsertRowid));
    })();
  }

  // ---------- Connexion ----------

  /** Vérifie l'e-mail et le mot de passe, ouvre une session et renvoie son identifiant secret. */
  async login(input: { email?: unknown; password?: unknown }): Promise<string> {
    await this.init();
    const email = String(input.email ?? "").trim().toLowerCase().slice(0, 200);
    const user = this.conn.prepare("SELECT * FROM users WHERE email = ?").get(email) as UserRow | undefined;
    if (!(await this.checkPassword(email, input.password, user))) throw new HttpError(401, "E-mail ou mot de passe incorrect.");
    this.conn.prepare("DELETE FROM sessions WHERE expires_at <= ?").run(this.now());
    return this.openSession(user!.id);
  }

  /** Compare un mot de passe, avec 5 échecs au plus par e-mail et par quart d'heure. */
  private async checkPassword(email: string, password: unknown, user: UserRow | undefined): Promise<boolean> {
    const since = this.now() - FAILURE_WINDOW;
    this.conn.prepare("DELETE FROM login_failures WHERE at <= ?").run(since);
    const { n, first } = this.conn.prepare("SELECT COUNT(*) AS n, MIN(at) AS first FROM login_failures WHERE email = ?").get(email) as { n: number; first: number };
    if (n >= MAX_FAILURES) {
      const minutes = Math.max(1, Math.ceil((first - since) / 60_000));
      throw new HttpError(429, `Trop d'essais ratés. Réessaie dans ${minutes} minute${minutes > 1 ? "s" : ""}.`);
    }
    // L'essai compte comme raté dès le départ : en envoyer plusieurs à la fois ne contourne pas la limite.
    this.conn.prepare("INSERT INTO login_failures (email, at) VALUES (?, ?)").run(email, this.now());
    const text = typeof password === "string" && password.length <= MAX_PASSWORD ? password : "";
    const ok = (await verifyPassword(text, user?.password_hash ?? (await this.decoy))) && user !== undefined;
    if (ok) this.conn.prepare("DELETE FROM login_failures WHERE email = ?").run(email);
    return ok;
  }

  private openSession(userId: number): string {
    const token = randomBytes(32).toString("base64url");
    const now = this.now();
    this.conn.prepare("INSERT INTO sessions (id_hash, user_id, created_at, expires_at, last_seen_at) VALUES (?, ?, ?, ?, ?)").run(digest(token), userId, now, now + SESSION_DAYS * DAY, now);
    return token;
  }

  /** À qui appartient cette session ? null si elle est inconnue ou expirée. */
  session(token: string): Session | null {
    const row = this.conn
      .prepare("SELECT m.id, m.role, u.must_change_password AS must FROM sessions s JOIN users u ON u.id = s.user_id JOIN members m ON m.id = u.member_id WHERE s.id_hash = ? AND s.expires_at > ?")
      .get(digest(token), this.now()) as { id: string; role: Member["role"]; must: number } | undefined;
    if (!row) return null;
    this.conn.prepare("UPDATE sessions SET last_seen_at = ? WHERE id_hash = ?").run(this.now(), digest(token));
    return { memberId: row.id, role: row.role, mustChangePassword: row.must === 1 };
  }

  logout(token: string) {
    this.conn.prepare("DELETE FROM sessions WHERE id_hash = ?").run(digest(token));
  }

  me(caller: Caller) {
    const user = this.userOf(caller.memberId);
    return { memberId: user.member_id, email: user.email, mustChangePassword: user.must_change_password === 1, household: (getMeta(this.conn, "household") ?? "pret") as Household };
  }

  /** Change son propre mot de passe et ferme ses sessions sur les autres appareils. */
  async changePassword(caller: Caller, token: string, input: { current?: unknown; next?: unknown }) {
    const user = this.userOf(caller.memberId);
    const next = cleanPassword(input.next);
    if (!(await this.checkPassword(user.email, input.current, user))) throw new HttpError(400, "Le mot de passe actuel n'est pas le bon.");
    if (next === input.current) throw new HttpError(400, "Choisis un mot de passe différent de l'actuel.");
    const hash = await hashPassword(next);
    this.conn.transaction(() => {
      this.conn.prepare("UPDATE users SET password_hash = ?, must_change_password = 0 WHERE id = ?").run(hash, user.id);
      this.conn.prepare("DELETE FROM sessions WHERE user_id = ? AND id_hash <> ?").run(user.id, digest(token));
    })();
  }

  // ---------- Membres ----------

  /** L'admin voit tout ; un membre voit ses réglages et, des autres, seulement le prénom. */
  async members(caller: Caller): Promise<{ members: Member[]; logins: Login[] }> {
    await this.init();
    const mine = (id: string) => isPrivileged(caller) || id === caller.memberId;
    const users = this.conn.prepare("SELECT * FROM users").all() as UserRow[];
    return {
      members: this.loadMembers().map((m) => (mine(m.id) ? m : { ...m, monthlyIncome: 0, idleThreshold: 0, emergencyMonths: 0 })),
      logins: users.filter((u) => mine(u.member_id)).map((u) => ({ memberId: u.member_id, email: u.email, mustChangePassword: u.must_change_password === 1 })),
    };
  }

  /**
   * Crée le compte de connexion d'un membre, avec un mot de passe provisoire à lui dire de vive voix.
   * Pour un membre qui a déjà un compte (mot de passe oublié) : en donne un nouveau et ferme ses sessions.
   */
  async invite(caller: Caller, input: { memberId?: unknown; email?: unknown }): Promise<{ email: string; password: string }> {
    requireAdmin(caller);
    const memberId = String(input.memberId ?? "");
    const email = cleanEmail(input.email);
    if (memberId === caller.memberId) throw new HttpError(400, "Pour ton propre compte, change ton mot de passe dans « Mon compte ».");
    if (!this.loadMembers().some((m) => m.id === memberId)) throw new HttpError(404, "Membre introuvable.");
    const password = temporaryPassword();
    const hash = await hashPassword(password);
    this.conn.transaction(() => {
      if (this.conn.prepare("SELECT 1 FROM users WHERE email = ? AND member_id <> ?").get(email, memberId)) throw new HttpError(409, "Cet e-mail sert déjà à un autre membre.");
      this.conn
        .prepare(
          "INSERT INTO users (member_id, email, password_hash, must_change_password) VALUES (?, ?, ?, 1) ON CONFLICT(member_id) DO UPDATE SET email = excluded.email, password_hash = excluded.password_hash, must_change_password = 1",
        )
        .run(memberId, email, hash);
      this.conn.prepare("DELETE FROM sessions WHERE user_id = (SELECT id FROM users WHERE member_id = ?)").run(memberId);
      this.conn.prepare("DELETE FROM login_failures WHERE email = ?").run(email);
    })();
    return { email, password };
  }

  async run(caller: Caller, action: Action) {
    await this.init();
    this.conn.transaction(() => {
      switch (action.type) {
        case "updateMember": {
          if (!isPrivileged(caller) && action.memberId !== caller.memberId) throw new HttpError(403, "Tu ne peux modifier que tes propres données.");
          if (!isPrivileged(caller) && action.patch.role) throw new HttpError(403, "Seul l'administrateur change les rôles.");
          const old = this.loadMembers().find((m) => m.id === action.memberId);
          if (!old) throw new HttpError(404, "Membre introuvable.");
          this.writeMember(cleanMember({ ...old, ...action.patch, id: old.id }));
          if (this.countAdminLogins() === 0) throw new HttpError(400, "Il faut garder au moins un administrateur qui peut se connecter.");
          return;
        }
        case "addMember":
          requireAdmin(caller);
          if (this.loadMembers().some((m) => m.id === action.id)) throw new HttpError(409, "Ce membre existe déjà.");
          this.writeMember(cleanMember({ id: action.id, name: action.name, role: "membre", monthlyIncome: 0, idleThreshold: 2000, emergencyMonths: 3 }));
          return;
        case "startEmpty": {
          requireAdmin(caller);
          if (action.memberId !== caller.memberId) throw new HttpError(400, "Le foyer vide garde la personne qui le crée.");
          return this.replaceMembers(caller, this.loadMembers().filter((m) => m.id === caller.memberId));
        }
        case "resetDemo": {
          requireAdmin(caller);
          // L'admin prend la place du premier membre de la démonstration, sous son prénom.
          const name = this.loadMembers().find((m) => m.id === caller.memberId)?.name;
          return this.replaceMembers(caller, SEED_DATA.members, name);
        }
        case "importData":
          requireAdmin(caller);
          return this.replaceMembers(caller, action.data.members);
        default:
          throw new HttpError(400, `Action non gérée par le service identite : ${action.type}.`);
      }
    })();
  }

  /**
   * Remplace tous les membres. La personne connectée garde son compte : relié au membre qui porte
   * son identifiant, sinon à un admin sans compte de connexion, sinon elle est ajoutée.
   * Les comptes de connexion des membres disparus sont supprimés.
   */
  private replaceMembers(caller: Caller, incoming: Member[], callerName?: string) {
    const before = this.loadMembers();
    const user = this.userOf(caller.memberId);
    const taken = new Set((this.conn.prepare("SELECT member_id FROM users WHERE id <> ?").all(user.id) as { member_id: string }[]).map((r) => r.member_id));
    const target = incoming.find((m) => m.id === user.member_id) ?? incoming.find((m) => m.role === "admin" && !taken.has(m.id)) ?? before.find((m) => m.id === user.member_id)!;
    const members = [...incoming.filter((m) => m.id !== target.id), { ...target, role: "admin" as const, name: callerName ?? target.name }];
    const ids = new Set(members.map((m) => m.id));
    // Dans l'ordre reçu ; writeMember met à jour ceux qui existent déjà.
    for (const m of [...incoming.map((x) => members.find((y) => y.id === x.id)!), ...members.filter((m) => !incoming.some((x) => x.id === m.id))]) this.writeMember(cleanMember(m));
    this.conn.prepare("UPDATE users SET member_id = ? WHERE id = ?").run(target.id, user.id);
    for (const m of before) if (!ids.has(m.id)) this.conn.prepare("DELETE FROM members WHERE id = ?").run(m.id);
    this.setHousehold("pret");
  }

  // ---------- Base ----------

  private setHousehold(value: Household) {
    setMeta(this.conn, "household", value);
  }

  private countUsers() {
    return (this.conn.prepare("SELECT COUNT(*) AS n FROM users").get() as { n: number }).n;
  }

  private countAdminLogins() {
    return (this.conn.prepare("SELECT COUNT(*) AS n FROM users u JOIN members m ON m.id = u.member_id WHERE m.role = 'admin'").get() as { n: number }).n;
  }

  private userOf(memberId: string | null): UserRow {
    const user = this.conn.prepare("SELECT * FROM users WHERE member_id = ?").get(memberId) as UserRow | undefined;
    if (!user) throw new HttpError(401, "Connecte-toi pour continuer.");
    return user;
  }

  private loadMembers(): Member[] {
    return (this.conn.prepare("SELECT * FROM members ORDER BY rowid").all() as Record<string, unknown>[]).map((r) => ({
      id: String(r.id),
      name: String(r.name),
      role: r.role === "admin" ? "admin" : "membre",
      monthlyIncome: Number(r.monthly_income),
      idleThreshold: Number(r.idle_threshold),
      emergencyMonths: Number(r.emergency_months),
    }));
  }

  private writeMember(m: Member) {
    this.conn
      .prepare(
        "INSERT INTO members (id, name, role, monthly_income, idle_threshold, emergency_months) VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT(id) DO UPDATE SET name = excluded.name, role = excluded.role, monthly_income = excluded.monthly_income, idle_threshold = excluded.idle_threshold, emergency_months = excluded.emergency_months",
      )
      .run(m.id, m.name, m.role, m.monthlyIncome, m.idleThreshold, m.emergencyMonths);
  }
}

// ---------- Vérification de ce qui est reçu ----------

function cleanName(v: unknown): string {
  const name = typeof v === "string" ? v.trim() : "";
  if (!name || name.length > 80) throw new HttpError(400, "Indique un prénom.");
  return name;
}

function cleanEmail(v: unknown): string {
  const email = typeof v === "string" ? v.trim().toLowerCase() : "";
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 200) throw new HttpError(400, "Cette adresse e-mail n'est pas valide.");
  return email;
}

function cleanPassword(v: unknown): string {
  if (typeof v !== "string" || v.length < MIN_PASSWORD) throw new HttpError(400, `Le mot de passe doit faire au moins ${MIN_PASSWORD} caractères.`);
  if (v.length > MAX_PASSWORD) throw new HttpError(400, "Ce mot de passe est trop long.");
  return v;
}

function cleanMember(m: Member): Member {
  const amount = (v: unknown) => {
    if (typeof v !== "number" || !Number.isFinite(v) || v < 0) throw new HttpError(400, "Ce montant n'est pas valide.");
    return v;
  };
  if (typeof m.id !== "string" || !/^[\w-]{1,80}$/.test(m.id)) throw new HttpError(400, "Identifiant de membre non valide.");
  if (m.role !== "admin" && m.role !== "membre") throw new HttpError(400, "Rôle inconnu.");
  return { id: m.id, name: cleanName(m.name), role: m.role, monthlyIncome: amount(m.monthlyIncome), idleThreshold: amount(m.idleThreshold), emergencyMonths: Math.round(amount(m.emergencyMonths)) };
}
