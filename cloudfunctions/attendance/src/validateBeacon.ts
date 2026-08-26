type Session = { organizationId: string; venueId: string; expiresAt: string };
type DetectedBeacon = { uuid: string; major: number; minor: number };
type Binding = DetectedBeacon & { organizationId: string; venueId: string; status: 'active' | 'inactive' };

export function validateBeacon(input: { session: Session; detected: DetectedBeacon; bindings: Binding[]; now: string }) {
  if (input.now > input.session.expiresAt) return { valid: false, reason: '签到会话已结束。' };
  const binding = input.bindings.find((item) => item.organizationId === input.session.organizationId && item.venueId === input.session.venueId && item.status === 'active' && item.uuid === input.detected.uuid && item.major === input.detected.major && item.minor === input.detected.minor);
  return binding ? { valid: true } : { valid: false, reason: '未发现该场地已绑定的设备。' };
}
