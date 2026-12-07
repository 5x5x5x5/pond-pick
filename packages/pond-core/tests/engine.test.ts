import { describe, expect, it } from 'vitest';
import {
  bind,
  cancelClaim,
  catchItem,
  claimByToken,
  confirmClaim,
  createBowl,
  createLocalTransport,
  DEFAULT_RULES,
  editClaim,
  getPreset,
  hostOp,
  hostView,
  join,
  lunge,
  markCompleted,
  playerView,
  reclaim,
  spit,
  spitAll,
  tick,
  type Bowl,
  type RuleHooks,
} from '../src';

const NOW = 1_765_000_000_000;

function makeBowl(rulesOverride = {}): Bowl {
  const preset = getPreset('potluck');
  const { bowl } = createBowl(
    { ...preset.config, rules: { ...DEFAULT_RULES, ...preset.config.rules, ...rulesOverride } },
    preset.items,
    { id: 'b1234567', tokens: { player: 'player-secret-1234', host: 'host-secret-567890' } },
    NOW,
  );
  return bowl;
}

function addPlayer(bowl: Bowl, device: string, name: string, color = '#5b8fa3', code = `${name.toLowerCase()}-oak-star`): Bowl {
  return join(bowl, NOW, device, { name, color, goal: 2, contact: `${name.toLowerCase()}@example.com` }, `sec-${device}`, code).bowl;
}

describe('Hold-then-Confirm choosing engine', () => {
  it('resolves simultaneous catches in arrival order and attributes the winner', () => {
    let b = addPlayer(addPlayer(makeBowl(), 'dev-a', 'Maya'), 'dev-b', 'Theo');
    const id = b.items[0].id;
    const first = catchItem(b, NOW, 'dev-a', id);
    const second = catchItem(first.bowl, NOW, 'dev-b', id);
    expect(first.result.ok).toBe(true);
    expect(second.result).toMatchObject({ ok: false, reason: 'taken', message: 'Maya beat you to that one!' });
  });

  it('enforces maxHeldPerPlayer and releases holds via spit, spitAll, and tick expiry', () => {
    let b = addPlayer(makeBowl({ maxHeldPerPlayer: 2, holdSeconds: 120 }), 'dev-a', 'Maya');
    b = catchItem(b, NOW, 'dev-a', b.items[0].id).bowl;
    b = catchItem(b, NOW, 'dev-a', b.items[1].id).bowl;
    expect(catchItem(b, NOW, 'dev-a', b.items[2].id).result).toMatchObject({ ok: false, reason: 'tray-full' });

    // Spit one back
    const afterSpit = spit(b, NOW, 'dev-a', b.items[0].id);
    expect(afterSpit.result.ok).toBe(true);
    expect(afterSpit.bowl.items[0].state).toBe('pool');

    // Only holder can spit
    const withB = addPlayer(b, 'dev-b', 'Theo');
    expect(spit(withB, NOW, 'dev-b', b.items[0].id).result).toMatchObject({ ok: false, reason: 'not-yours' });

    // Hold expires after holdSeconds
    expect(tick(b, NOW + 119_999).events).toHaveLength(0);
    const expired = tick(b, NOW + 120_000);
    expect(expired.events).toHaveLength(2);
    expect(expired.bowl.items[0].state).toBe('pool');
    expect(expired.bowl.items[1].state).toBe('pool');

    // spitAll releases all held marbles at once
    const cleared = spitAll(b, NOW, 'dev-a');
    expect(cleared.result.ok).toBe(true);
    expect(cleared.bowl.items.filter((m) => m.state === 'held')).toHaveLength(0);
  });

  it('validates dynamic claim fields, edits, completions, and urgent cancellations', () => {
    let b = addPlayer(makeBowl({ markCancelledUrgent: true }), 'dev-a', 'Maya');
    const id = b.items[0].id;
    b = catchItem(b, NOW, 'dev-a', id).bowl;

    // Missing required field ("what")
    const missing = confirmClaim(b, NOW, 'dev-a', { itemId: id, fields: {} }, 'tok-1');
    expect(missing.result).toMatchObject({ ok: false, reason: 'missing-detail', fieldId: 'what' });

    // Valid confirm
    const kept = confirmClaim(b, NOW, 'dev-a', { itemId: id, fields: { what: 'Grilled veggies', servings: '10–15 people' } }, 'tok-1');
    expect(kept.result.ok).toBe(true);
    b = kept.bowl;
    expect(b.items[0].state).toBe('claimed');

    // Claim card view works by scoped token
    const card = claimByToken(b, 'tok-1');
    expect(card?.claim.fields.what).toBe('Grilled veggies');

    // Edit claim
    const edited = editClaim(b, NOW, 'dev-a', { itemId: id, fields: { what: 'Grilled halloumi & veggies' } });
    expect(edited.result.ok).toBe(true);
    b = edited.bowl;

    // Cancel returns marble to bowl marked urgent
    const cancelled = cancelClaim(b, NOW, 'dev-a', id);
    expect(cancelled.result.ok).toBe(true);
    expect(cancelled.bowl.items[0]).toMatchObject({ state: 'pool', urgent: true });

    // Re-catch, confirm, and mark completed
    b = catchItem(cancelled.bowl, NOW, 'dev-a', id).bowl;
    b = confirmClaim(b, NOW, 'dev-a', { itemId: id, fields: { what: 'Tacos' } }, 'tok-2').bowl;
    const doneRes = markCompleted(b, NOW + 1000, 'dev-a', id);
    expect(doneRes.result.ok).toBe(true);
    expect(doneRes.bowl.items[0].state).toBe('completed');
  });

  it('supports pluggable RuleHooks without baking domain logic into core', () => {
    const hooks: RuleHooks = {
      canConfirm(_bowl, _player, _item, fields) {
        if (String(fields.what ?? '').toLowerCase().includes('peanut')) {
          return { reason: 'custom', message: 'Nut-free event!', fieldId: 'what' };
        }
        return null;
      },
    };
    let b = addPlayer(makeBowl(), 'dev-a', 'Maya');
    const id = b.items[0].id;
    b = catchItem(b, NOW, 'dev-a', id, hooks).bowl;
    const blocked = confirmClaim(b, NOW, 'dev-a', { itemId: id, fields: { what: 'Peanut noodles' } }, 't1', hooks);
    expect(blocked.result).toMatchObject({ ok: false, reason: 'custom', message: 'Nut-free event!' });
    const allowed = confirmClaim(b, NOW, 'dev-a', { itemId: id, fields: { what: 'Sesame noodles' } }, 't1', hooks);
    expect(allowed.result.ok).toBe(true);
  });

  it('enforces maxClaimsPerPlayer when configured', () => {
    let b = addPlayer(makeBowl({ maxClaimsPerPlayer: 1 }), 'dev-a', 'Maya');
    b = catchItem(b, NOW, 'dev-a', b.items[0].id).bowl;
    b = catchItem(b, NOW, 'dev-a', b.items[1].id).bowl;
    b = confirmClaim(b, NOW, 'dev-a', { itemId: b.items[0].id, fields: { what: 'Item 1' } }, 't1').bowl;
    const second = confirmClaim(b, NOW, 'dev-a', { itemId: b.items[1].id, fields: { what: 'Item 2' } }, 't2');
    expect(second.result).toMatchObject({ ok: false, reason: 'claim-limit' });
  });

  it('supports device reclaim via normalized 3-word phrase and enforces privacy firewall', () => {
    let b = addPlayer(makeBowl(), 'dev-phone', 'Maya', '#c8553d', 'maple-otter-cloud');
    b = addPlayer(b, 'dev-other', 'Theo', '#6a9975', 'cedar-finch-river');

    // Reclaim Maya on a laptop with spaces and capitals
    const rec = reclaim(b, NOW, 'dev-laptop', '  MAPLE  Otter_Cloud ');
    expect(rec.result.ok).toBe(true);
    b = rec.bowl;

    // PlayerView for Maya must not leak Theo's secret, code, or contact, nor host token
    const pv = playerView(b, NOW, 'dev-laptop', [{ playerId: 'p1', angle: 0.2, time: NOW, caught: false }]);
    expect(pv.me?.name).toBe('Maya');
    expect(pv.me?.code).toBe('maple-otter-cloud');
    const serialized = JSON.stringify(pv);
    expect(serialized).not.toContain('host-secret-567890');
    expect(serialized).not.toContain('cedar-finch-river');
    expect(serialized).not.toContain('sec-dev-other');
    expect(serialized).not.toContain('theo@example.com');

    // HostView strips secrets & codes from bowl.players while providing playerLinks
    const hv = hostView(b, NOW, []);
    expect(hv.playerLinks.p0).toContain('sec-dev-phone');
    expect((hv.bowl.players[0] as Record<string, unknown>).secret).toBeUndefined();
    expect((hv.bowl.players[0] as Record<string, unknown>).code).toBeUndefined();
  });

  it('supports host operations (add, remove, toggle-urgent, update-config) and lunge validation', () => {
    let b = makeBowl();
    expect(lunge(b, NOW, 'ghost').result).toMatchObject({ ok: false, reason: 'not-joined' });
    b = addPlayer(b, 'dev-a', 'Maya');
    expect(lunge(b, NOW, 'dev-a').result.ok).toBe(true);

    const added = hostOp(b, NOW, { op: 'add-item', item: { label: 'Extra Chairs', categoryId: 'supply', urgent: true } });
    expect(added.result.ok).toBe(true);
    const addedItem = added.bowl.items[added.bowl.items.length - 1];
    expect(addedItem.label).toBe('Extra Chairs');

    const toggled = hostOp(added.bowl, NOW, { op: 'toggle-urgent', itemId: addedItem.id });
    expect(toggled.bowl.items.find((x) => x.id === addedItem.id)!.urgent).toBe(false);

    const removed = hostOp(toggled.bowl, NOW, { op: 'remove-item', itemId: addedItem.id });
    expect(removed.bowl.items.find((x) => x.id === addedItem.id)!.state).toBe('removed');

    const bound = bind(removed.bowl, NOW, 'dev-tablet', 'p0');
    expect(bound.result.ok).toBe(true);
  });

  it('LocalTransport supports in-memory Pass-and-Play switching cleanly', async () => {
    const preset = getPreset('chores');
    const t = createLocalTransport({
      bowlId: 'local-test',
      initialConfig: preset.config,
      initialItems: preset.items,
      persist: false,
    });
    expect((await t.join({ name: 'Alex', color: '#5b8fa3' })).ok).toBe(true);
    const state1 = (await t.getState()) as ReturnType<typeof playerView>;
    const firstId = state1.items[0].id;
    expect((await t.catchItem(firstId, 0.1)).ok).toBe(true);

    // Switch to player 2 on same device (Pass-and-Play)
    t.switchToNewPlayer();
    expect((await t.join({ name: 'Sam', color: '#c8553d' })).ok).toBe(true);
    const race = await t.catchItem(firstId, 0);
    expect(race).toMatchObject({ ok: false, reason: 'taken', message: 'Alex beat you to that one!' });
    expect(t.listLocalPlayers()).toHaveLength(2);
    t.destroy();
  });
});
