import test from 'node:test';
import assert from 'node:assert/strict';
import { createDirectTelemetryProjector, projectDirectTelemetry } from '../web/js/direct-telemetry.js';
import { fromLive, suggestedProfile } from '../../app/app-js/model.js';

test('ships, instruments, vitals and weapons are readable by the existing dashboard', () => {
  const frame = projectDirectTelemetry({
    header: { sequence: '1' },
    actor: {
      state: { locomotion: 'ACTOR_LOCOMOTION_STATE_SEATED', crew_role: 'ACTOR_CREW_ROLE_PILOT',
        operator_mode: 'ACTOR_OPERATOR_MODE_FLIGHT', player_name: 'Pilot', uec_balance: '320',
        location: { hierarchy: [{ display_name: 'Area18' }] } },
      vitals: { health: { current: 72, max: 85 }, oxygen: { current: 55, max: 100 } },
      environment: { breathable_atmosphere: true },
    },
    vehicle: { state: { name: 'Hornet', type: 'VEHICLE_TYPE_SPACESHIP', health: 0.75,
      power: { engines: true, powerplants: true },
      annunciators: { shld: 'ANNUNCIATOR_STATE_MINOR_ON' },
      shields: { level: .5, faces: [.4, .5, .6, .7] },
      flight: { state: { gear: 'VEHICLE_COMPONENT_DEPLOYMENT_STATE_DEPLOYED' },
        settings: { ifcs_coupled: { enabled: true } },
        instruments: { speed: 240, heading: 190, radar_altitude: 355, altitude: 575, hydrogen_fuel: .88 } },
      master_mode: { mode: 'VEHICLE_MASTER_MODE_SCM' } } },
    weapons: { weapons: [{ name: 'TestGun', is_powered: true, ready_to_fire: true }],
      countermeasures: [{ type: 'COUNTERMEASURE_TYPE_NOISE', amount: 2 }] },
    game: { state: 'GAME_STATE_IN_GAME', debug: { fps: 55, network: { ping_ms: 18 }, shard_id: 'shard-1' } },
  });
  assert.deepEqual(frame.telemetry, { status: 'live', build: '5.0' });
  assert.equal(frame.shard, 'shard-1');
  const dash = fromLive(frame, []);
  assert.equal(suggestedProfile(dash), 'flight');
  assert.equal(dash.player.name, 'Pilot');
  assert.equal(dash.player.uec, 320);
  assert.equal(dash.vitals.health, 72);
  assert.equal(dash.vitals.healthMax, 85);
  assert.equal(Math.round(dash.vitals.oxygen), 55);
  assert.equal(dash.vehicle.hull, 75);
  assert.equal(dash.vehicle.shields.level, 50);
  assert.equal(dash.vehicle.flight.speed, 240);
  assert.equal(dash.vehicle.flight.heading, 190);
  assert.equal(dash.vehicle.flight.gear, 'deployed');
  assert.equal(dash.vehicle.flight.coupled, true);
  assert.equal(dash.vehicle.flight.qtFuel, null);
  assert.equal(dash.vehicle.systems.find(system => system.id === 'engines').on, true);
  assert.equal(dash.vehicle.systems.find(system => system.id === 'shields').ann, 'minor');
  assert.equal(dash.weapons.cm.noise, 2);
  assert.equal(dash.game.ping, 18);
});

test('camel-case JSON, optional readings, and on-foot frames are handled safely', () => {
  const frame = projectDirectTelemetry({
    game: { state: 'GAME_STATE_IN_GAME' },
    actor: { state: { locomotion: 'ACTOR_LOCOMOTION_STATE_ON_FOOT', playerName: 'Test' },
      vitals: { bodyTemperature: { current: 'NaN', max: 370 } } },
    vehicle: { state: { name: 'Previous ship' } },
  });
  const dash = fromLive(frame, []);
  assert.equal(suggestedProfile(dash), 'suit');
  assert.equal(dash.player.name, 'Test');
  assert.equal(dash.vehicle, null);
  assert.equal(dash.vitals.health, null);
});

test('contract updates preserve details for one revision and clear on a new session', () => {
  const project = createDirectTelemetryProjector();
  const frame = contract => ({ actor: { state: { tracked_contract: contract } } });
  assert.equal(project(frame({ details: { contract_id: 'fake', title: 'Repair', ends_at_unix_ms: '1787928000000' } })).live.actor.contract.title, 'Repair');
  assert.equal(project(frame({ revision: 0 })).live.actor.contract.endsAt, 1787928000000);
  assert.equal(project(frame({ revision: 1 })).live.actor.contract, null);
  assert.equal(project(frame({ revision: 1, details: { title: 'Deliver' } })).live.actor.contract.title, 'Deliver');
  assert.equal(project(null).telemetry.status, 'waiting');
  assert.equal(project(frame({ revision: 1 })).live.actor.contract, null);
});

test('discrete events survive frame coalescing without duplicating the same event', () => {
  const project = createDirectTelemetryProjector();
  const event = { header: { game_time_unix_ms: '1787928000000' },
    events: { events: [{ type: 'GAME_EVENT_TYPE_ACTOR_SPAWN' }] } };
  project(event);
  project(event);
  assert.deepEqual(project({ header: { sequence: '2' } }).events, [{ type: 'actor_spawn', t: 1787928000000 }]);
  assert.deepEqual(project(null).events, []);
});
