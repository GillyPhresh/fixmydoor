import bcrypt from "bcrypt";
import { prisma } from "./prisma";

export async function hashPassword(password: string): Promise<string> {
  return bcrypt.hash(password, 12); // Increased rounds for better security
}

export async function verifyPassword(
  password: string,
  hash: string
): Promise<boolean> {
  return bcrypt.compare(password, hash);
}

export async function createAdminUser(username: string, password: string) {
  // Validate password strength
  if (password.length < 8) {
    throw new Error("Password must be at least 8 characters long");
  }
  if (!/(?=.*[a-z])(?=.*[A-Z])(?=.*\d)/.test(password)) {
    throw new Error(
      "Password must contain at least one uppercase letter, one lowercase letter, and one number"
    );
  }

  const hashedPassword = await hashPassword(password);
  return prisma.admin.create({
    data: {
      username,
      password: hashedPassword,
    },
  });
}

export async function findAdminByUsername(username: string) {
  return prisma.admin.findUnique({
    where: { username },
  });
}

// Identity is server-owned. A matching customer or technician email grants no access.
export const managers = new Map([
  ["ampofor55@gmail.com", { name: "Richard Ampofo", title: "CEO" }],
  ["gilbertasare01@gmail.com", { name: "Gilbert Asare Marfo", title: "CTO" }],
]);
