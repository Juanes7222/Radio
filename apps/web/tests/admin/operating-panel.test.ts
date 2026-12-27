import { describe, expect, it } from 'vitest';
import { read } from './files';

describe('admin interaction guardrails', () => {
  it('keeps destructive notification changes behind confirmation', () => {
    const page = read('src/pages/admin/AdminNotificationPrograms.tsx');
    expect(page).toContain('setPending(program)');
    expect(page).toMatch(/onConfirm=\{[^}]+notifiable: false/);
    expect(page).not.toContain('notifiable: checked');
    expect(page).toContain('disabled={busy || !program.isProgram}');
  });

  it('keeps the daily agenda available with the weekly grid', () => {
    const page = read('src/pages/admin/AdminSchedule.tsx');
    expect(page).toContain("mobile ? 'day' : 'list'");
    expect(page).toContain('aria-label="Día de programación"');
    expect(page).toContain('item.start_timestamp < startDay + 86400 && item.end_timestamp > startDay');
    expect(page).toContain('min-h-11');
  });

  it('keeps both inboxes actionable and restores focus on narrow screens', () => {
    for (const name of ['PrayerRequests', 'Feedback']) {
      const page = read(`src/pages/admin/Admin${name}.tsx`);
      expect(page).toContain('<InboxList');
      expect(page).toContain('aria-label="Estado del mensaje"');
    }
    const inbox = read('src/components/admin/InboxList.tsx');
    expect(inbox).toContain('onCloseAutoFocus');
    expect(inbox).toContain('focus({ preventScroll: true })');
  });

  it('uses native controls for admin pagination', () => {
    const page = read('src/components/ui-custom/AdminPagination.tsx');
    expect(page).not.toContain('PaginationLink');
    expect(page).toContain('aria-current=');
    expect(page).toContain('aria-label="Página siguiente"');
  });
});
