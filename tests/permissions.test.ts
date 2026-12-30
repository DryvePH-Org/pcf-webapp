import { describe, expect, it } from 'vitest';

import {
  ACTION_ROLES,
  ALL_ROLES,
  ROLE_LABELS,
  canAccessRoute,
  canPerform,
  type Action,
  type Role,
} from '@/lib/permissions';
import { isItemActive, isNavActive, itemIndicator, mobileNavFor, navFor, navPagesFor, sectionTabsFor } from '@/lib/navigation';

describe('canAccessRoute', () => {
  it.each<[Role, string, boolean]>([
    ['admin', '/dashboard', true],
    ['admin', '/vouchers', true],
    ['admin', '/approvals', true],
    ['admin', '/replenishments', true],
    ['admin', '/cash-count', false],
    ['admin', '/reports', false],
    ['admin', '/audit', true],
    ['admin', '/admin/users', true],
    ['admin', '/admin/funds', true],
    ['admin', '/admin/categories', true],
    ['custodian', '/vouchers', true],
    ['custodian', '/vouchers/new', true],
    ['custodian', '/cash-count', false],
    ['custodian', '/approvals', false],
    ['custodian', '/reports', false],
    ['custodian', '/audit', false],
    ['custodian', '/admin/users', false],
    ['approver', '/approvals', true],
    ['approver', '/vouchers', true],
    ['approver', '/vouchers/new', true],
    ['approver', '/replenishments', true],
    ['approver', '/admin/funds', false],
    ['accounting', '/replenishments', true],
    ['accounting', '/funds', true],
    ['custodian', '/funds', false],
    ['requester', '/funds', false],
    ['accounting', '/reports', false],
    ['accounting', '/audit', true],
    ['accounting', '/vouchers', true],
    ['accounting', '/vouchers/new', false],
    ['accounting', '/cash-count', false],
    ['accounting', '/admin/categories', false],
  ])('%s on %s → %s', (role, pathname, expected) => {
    expect(canAccessRoute(role, pathname)).toBe(expected);
  });

  it('matches nested routes but not sibling prefixes', () => {
    expect(canAccessRoute('custodian', '/vouchers/abc/receipt')).toBe(true);
    expect(canAccessRoute('approver', '/vouchers/abc/receipt')).toBe(true);
    expect(canAccessRoute('custodian', '/vouchers-archive')).toBe(false);
  });

  it('keeps voucher creation restricted while the list stays readable', () => {
    for (const role of ['admin', 'custodian', 'approver'] as const) {
      expect(canAccessRoute(role, '/vouchers/new')).toBe(true);
    }
    expect(canAccessRoute('accounting', '/vouchers/new')).toBe(false);
  });

  it('denies unknown routes to every role', () => {
    for (const role of ALL_ROLES) {
      expect(canAccessRoute(role, '/login')).toBe(false);
      expect(canAccessRoute(role, '/unknown')).toBe(false);
      expect(canAccessRoute(role, '/')).toBe(false);
    }
  });

  it('lets every role reach the dashboard', () => {
    for (const role of ALL_ROLES) {
      expect(canAccessRoute(role, '/dashboard')).toBe(true);
    }
  });
});

describe('canPerform', () => {
  it('separates duties between custodian, approver, and accounting', () => {
    const custodianActions: Action[] = [
      'voucher.create',
      'voucher.submit',
      'voucher.release',
      'voucher.void',
      'replenishment.create',
      'replenishment.submit',
    ];
    for (const action of custodianActions) {
      expect(canPerform('custodian', action)).toBe(true);
    }

    expect(canPerform('approver', 'voucher.approve')).toBe(true);
    expect(canPerform('approver', 'voucher.reject')).toBe(true);
    // Approvers can prepare their own vouchers but hold no fund or cash duties.
    for (const action of ['voucher.create', 'voucher.submit', 'voucher.release', 'voucher.void'] as const) {
      expect(canPerform('approver', action)).toBe(true);
    }
    for (const action of ['replenishment.create', 'replenishment.submit'] as const) {
      expect(canPerform('approver', action)).toBe(false);
    }
    expect(canPerform('accounting', 'voucher.create')).toBe(false);

    expect(canPerform('accounting', 'replenishment.review')).toBe(true);
    expect(canPerform('accounting', 'replenishment.close')).toBe(true);
    expect(canPerform('accounting', 'replenishment.create')).toBe(false);
    expect(canPerform('accounting', 'voucher.approve')).toBe(false);
  });

  it('grants admin every action', () => {
    for (const action of Object.keys(ACTION_ROLES) as Action[]) {
      expect(canPerform('admin', action)).toBe(true);
    }
  });

  it('never grants an action to a role outside its map', () => {
    for (const [action, roles] of Object.entries(ACTION_ROLES)) {
      for (const role of ALL_ROLES) {
        expect(canPerform(role, action as Action)).toBe(
          roles.includes(role),
        );
      }
    }
  });
});

describe('ROLE_LABELS', () => {
  it('labels every role', () => {
    for (const role of ALL_ROLES) {
      expect(ROLE_LABELS[role]).toBeTruthy();
    }
  });
});

describe('navigation', () => {
  it('only exposes routes the role can access', () => {
    for (const role of ALL_ROLES) {
      for (const item of navFor(role)) {
        expect(canAccessRoute(role, item.href)).toBe(true);
        for (const page of item.pages) expect(canAccessRoute(role, page.href)).toBe(true);
      }
    }
  });

  it('keeps every page a role may open within reach of its menu', () => {
    const pages = [
      '/dashboard', '/advances', '/approvals', '/replenishments',
      '/sheet-queue', '/accounting', '/funds', '/audit', '/admin/users', '/admin/funds', '/admin/categories', '/admin/sheets',
      '/admin/notifications', '/admin/telegram', '/admin/receipt-backup', '/admin/data',
    ];
    for (const role of ALL_ROLES) {
      expect([...navPagesFor(role)].sort()).toEqual(pages.filter((page) => canAccessRoute(role, page)).sort());
    }
  });

  it('shows settings only to admins', () => {
    for (const role of ALL_ROLES) {
      expect(navFor(role).some((item) => item.id === 'settings')).toBe(role === 'admin');
    }
  });

  it('fits the bottom bar of a phone and puts the rest under More', () => {
    for (const role of ALL_ROLES) {
      const { primary, overflow } = mobileNavFor(role);
      expect(primary.length + (overflow.length ? 1 : 0)).toBeLessThanOrEqual(5);
      expect([...primary, ...overflow]).toEqual(navFor(role));
    }
  });

  it('shows the tabs of an entry on its list pages only', () => {
    expect(sectionTabsFor('admin', '/admin/users')?.id).toBe('settings');
    expect(sectionTabsFor('admin', '/admin/users/123')).toBeNull();
    expect(sectionTabsFor('custodian', '/advances')).toBeNull();
  });

  it('keeps Cash advances marked on the page of a request, a voucher and its receipts', () => {
    const advances = navFor('custodian').find((item) => item.id === 'advances')!;
    for (const path of ['/advances', '/requests/1', '/requests/new', '/vouchers/1', '/liquidations/1']) expect(isItemActive(path, advances)).toBe(true);
    expect(isItemActive('/replenishments', advances)).toBe(false);
  });

  it('adds up what waits under an entry', () => {
    const funds = navFor('admin').find((item) => item.id === 'funds')!;
    expect(itemIndicator(funds, { '/funds': { action: 2, seen: 0 }, '/admin/funds': { action: 1, seen: 3 }, '/replenishments': { action: 9, seen: 9 } })).toEqual({ action: 3, seen: 3 });
    expect(itemIndicator(funds, {})).toBeUndefined();
  });

  it('marks a nav item active for its own route and children', () => {
    expect(isNavActive('/vouchers', '/vouchers')).toBe(true);
    expect(isNavActive('/vouchers/new', '/vouchers')).toBe(true);
    expect(isNavActive('/vouchers-archive', '/vouchers')).toBe(false);
    expect(isNavActive('/dashboard', '/vouchers')).toBe(false);
  });
});
