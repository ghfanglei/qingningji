import { randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';

const KEY_LEN = 64;

export interface PasswordHashResult {
  passwordHash: string;
  passwordSalt: string;
}

/**
 * 使用 Node.js 内置 crypto.scryptSync + 随机 16 字节盐生成密码哈希。
 */
export function hashPassword(password: string, salt?: string): PasswordHashResult {
  if (!password) {
    throw new Error('Password must not be empty');
  }
  const passwordSalt = salt ?? randomBytes(16).toString('hex');
  const derived = scryptSync(password, passwordSalt, KEY_LEN);
  return {
    passwordHash: derived.toString('hex'),
    passwordSalt,
  };
}

/**
 * 使用 timingSafeEqual 常量时间校验密码。
 */
export function verifyPassword(
  password: string,
  passwordHash?: string | null,
  passwordSalt?: string | null
): boolean {
  if (!password || !passwordHash || !passwordSalt) {
    return false;
  }
  try {
    const expected = Buffer.from(passwordHash, 'hex');
    const actual = scryptSync(password, passwordSalt, KEY_LEN);
    return expected.length === actual.length && timingSafeEqual(expected, actual);
  } catch {
    return false;
  }
}

/**
 * 根据学号生成学生初始密码：取学号后 6 位（不足 6 位取完整学号）。
 */
export function deriveInitialStudentPassword(studentNo: string): string {
  const clean = studentNo.trim();
  if (!clean) {
    throw new Error('studentNo is required to derive initial password');
  }
  return clean.length > 6 ? clean.slice(-6) : clean;
}
