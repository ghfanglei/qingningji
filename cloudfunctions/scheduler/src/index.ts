type AttendanceSession = { id: string; endsAt: string; status: 'open' | 'closed' };

export function closeExpiredSessions(sessions: AttendanceSession[], now: string) {
  return sessions.filter((session) => session.status === 'open' && session.endsAt < now).map((session) => ({ ...session, status: 'closed' as const }));
}
