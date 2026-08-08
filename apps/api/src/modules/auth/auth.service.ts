import { and, eq, gt } from "drizzle-orm";
import { generateSessionToken, hashOpaqueToken, hashPassword, normalizeUsername, verifyPassword } from "@gateway/auth";
import { sessions, users, type Database } from "@gateway/db";

const SESSION_MS = 7 * 24 * 60 * 60 * 1_000;

export class AuthService {
  constructor(private readonly db: Database, private readonly sessionSecret: string) {}

  async register(username: string, password: string) {
    const [user] = await this.db.insert(users).values({
      username: normalizeUsername(username),
      passwordHash: await hashPassword(password),
      displayName: normalizeUsername(username),
    }).returning({ id: users.id, username: users.username, role: users.role });
    if (!user) throw new Error("registration_failed");
    return user;
  }

  async login(username: string, password: string, userAgent?: string) {
    const [user] = await this.db.select().from(users).where(eq(users.username, normalizeUsername(username))).limit(1);
    if (!user || user.status !== "active" || !(await verifyPassword(user.passwordHash, password))) {
      throw new Error("invalid_credentials");
    }
    const token = generateSessionToken();
    await this.db.insert(sessions).values({
      userId: user.id,
      tokenHash: hashOpaqueToken(token, this.sessionSecret),
      expiresAt: new Date(Date.now() + SESSION_MS),
      userAgent,
    });
    return { token, user: { id: user.id, username: user.username, role: user.role, mustChangePassword: user.mustChangePassword } };
  }

  async authenticate(token: string) {
    const tokenHash = hashOpaqueToken(token, this.sessionSecret);
    const [result] = await this.db.select({
      sessionId: sessions.id,
      userId: users.id,
      username: users.username,
      role: users.role,
      status: users.status,
      mustChangePassword: users.mustChangePassword,
    }).from(sessions).innerJoin(users, eq(sessions.userId, users.id)).where(and(eq(sessions.tokenHash, tokenHash), gt(sessions.expiresAt, new Date()))).limit(1);
    return result?.status === "active" ? result : null;
  }

  async logout(token: string) {
    await this.db.delete(sessions).where(eq(sessions.tokenHash, hashOpaqueToken(token, this.sessionSecret)));
  }
}
