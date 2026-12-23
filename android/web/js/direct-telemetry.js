// Adapt RSI's protobuf JSON to the dashboard's existing live-frame contract.
const fieldAliases = new Map();
const get = (message, field) => {
  if (!message) return undefined;
  if (message[field] !== undefined) return message[field];
  if (!fieldAliases.has(field)) fieldAliases.set(field, field.replace(/_([a-z])/g, (_, letter) => letter.toUpperCase()));
  return message[fieldAliases.get(field)];
};
const list = value => Array.isArray(value) ? value : [];
const text = value => typeof value === 'string' ? value : '';
const number = (value, fallback = null) => {
  if (typeof value !== 'number' && (typeof value !== 'string' || !value.trim())) return fallback;
  const result = Number(value);
  return Number.isFinite(result) && Math.abs(result) < 1e30 ? result : fallback;
};
const enumValue = (value, prefix) => typeof value === 'string' ? value.replace(prefix, '').toLowerCase() : null;
const gauge = value => value ? { cur: number(value.current, 0), max: number(value.max, 0) } : null;
const available = value => value ? value.enabled === true : null;

function projectContract(details) {
  return details?.title ? {
    id: text(get(details, 'contract_id')),
    title: details.title,
    giver: text(get(details, 'giver_name')),
    objective: text(get(details, 'current_objective')?.text),
    done: number(get(details, 'objectives_completed'), 0),
    total: number(get(details, 'objectives_total'), 0),
    endsAt: number(get(details, 'ends_at_unix_ms'), 0),
  } : null;
}

function projectActor(actor, contract) {
  const state = actor.state ?? {};
  const { vitals, environment } = actor;
  const location = state.location ?? {};
  return {
    locomotion: enumValue(state.locomotion, 'ACTOR_LOCOMOTION_STATE_'),
    role: enumValue(get(state, 'crew_role'), 'ACTOR_CREW_ROLE_'),
    operator: enumValue(get(state, 'operator_mode'), 'ACTOR_OPERATOR_MODE_'),
    seat: text(get(state, 'seat_name')),
    name: text(get(state, 'player_name')),
    uec: number(get(state, 'uec_balance'), 0),
    crimestat: number(get(state, 'crime_stat'), 0),
    location: list(location.hierarchy).map(entry => text(get(entry, 'display_name'))).filter(Boolean),
    jurisdiction: text(get(location.jurisdiction, 'display_name')),
    armistice: get(location, 'armistice_zone') === true,
    vitals: vitals ? {
      health: gauge(vitals.health), oxygen: gauge(vitals.oxygen), hunger: gauge(vitals.hunger),
      thirst: gauge(vitals.thirst), bodyTemp: gauge(get(vitals, 'body_temperature')),
      heartRate: number(get(vitals, 'heart_rate'), 0), gravity: number(vitals.gravity, 0),
      pressure: number(vitals.pressure, 0), intox: number(get(vitals, 'intoxication_level'), 0),
    } : null,
    env: environment ? {
      temp: number(get(environment, 'external_temperature'), 0),
      radiation: number(get(environment, 'ambient_radiation_rate'), 0),
      breathable: get(environment, 'breathable_atmosphere') === true,
    } : null,
    contract,
    hasContractField: get(state, 'tracked_contract') != null,
  };
}

const powerGroups = ['powerplants', 'engines', 'weapons', 'coolers', 'life_support', 'gravity_generators',
  'sensors', 'shield_generators', 'shield_emitters'];
const annunciators = ['pwr', 'wpn', 'thr', 'shld', 'cool', 'qdrv', 'radr', 'prox', 'hit', 'misl'];
const extraFlightModes = {
  proxLanding: 'ifcs_proximity_assist_landing', stability: 'ifcs_stability', core: 'ifcs_core',
  wind: 'ifcs_wind_compensation', command: 'ifcs_command_behaviour',
};
const extraFlightSettings = {
  brakeBoost: 'ifcs_spacebreak_enables_boost', boostNoGsafe: 'ifcs_g_safe_disabled_by_boost',
  coursePred: 'course_prediction', lightAmp: 'flight_light_amplification',
  advScm: 'advanced_hud_enabled_scm', advNav: 'advanced_hud_enabled_nav', advLabels: 'advanced_hud_labels',
};

function projectFlight(flight) {
  if (!flight) return null;
  const { state, settings, instruments } = flight;
  const boost = instruments?.boost;
  return {
    landed: state ? get(state, 'is_landed') === true : null,
    gear: enumValue(state?.gear, 'VEHICLE_COMPONENT_DEPLOYMENT_STATE_'),
    vtol: enumValue(state?.vtol, 'VEHICLE_COMPONENT_DEPLOYMENT_STATE_'),
    speed: instruments ? number(instruments.speed, 0) : null,
    altitude: number(instruments?.altitude),
    radarAlt: instruments ? number(get(instruments, 'radar_altitude'), 0) : null,
    vsi: instruments ? number(get(instruments, 'vertical_speed_indicator'), 0) : null,
    density: instruments ? number(get(instruments, 'atmospheric_density'), 0) : null,
    heading: instruments ? number(instruments.heading, 0) : null,
    h2: instruments ? number(get(instruments, 'hydrogen_fuel'), 0) : null,
    qtFuel: number(get(instruments, 'quantum_fuel')),
    g: gauge(get(instruments, 'g_meter')),
    boost: boost ? { engaged: boost.engaged === true, output: number(boost.output, 0),
      reserves: number(boost.reserves, 0), critical: boost.critical === true } : null,
    coupled: available(get(settings, 'ifcs_coupled')),
    esp: available(get(settings, 'ifcs_esp')),
    gsafe: available(get(settings, 'ifcs_g_safe')),
    cruise: available(get(settings, 'ifcs_cruise_mode')),
    limiter: available(get(settings, 'ifcs_speed_limiter')),
    prox: available(get(settings, 'ifcs_proximity_assist')),
    gcomp: available(get(settings, 'ifcs_gravity_compensation')),
    more: settings ? Object.fromEntries([
      ...Object.entries(extraFlightModes).map(([key, field]) => [key, available(get(settings, field))]),
      ...Object.entries(extraFlightSettings).map(([key, field]) => [key, get(settings, field) === true]),
    ]) : null,
  };
}

function projectVehicle({ state }) {
  if (!state) return null;
  const masterMode = get(state, 'master_mode');
  const quantum = get(state, 'quantum_travel');
  const { power, shields, doors } = state;
  return {
    name: text(state.name), className: text(get(state, 'class_name')), maker: text(state.manufacturer),
    type: enumValue(state.type, 'VEHICLE_TYPE_'), health: number(state.health),
    lights: get(state, 'lights_enabled') === true,
    doors: doors ? { open: enumValue(get(doors, 'open_state'), 'DOOR_OPEN_STATE_'),
      lock: enumValue(get(doors, 'lock_state'), 'DOOR_LOCK_STATE_') } : null,
    ann: state.annunciators ? Object.fromEntries(annunciators.map(key =>
      [key, enumValue(state.annunciators[key], 'ANNUNCIATOR_STATE_')])) : {},
    power: power ? Object.fromEntries(powerGroups.map(key => [key, get(power, key) === true])) : null,
    shields: shields ? { level: number(shields.level, 0), faces: list(shields.faces).map(value => number(value)) } : null,
    mode: enumValue(masterMode?.mode, 'VEHICLE_MASTER_MODE_'),
    spooled: masterMode ? masterMode.spooled === true : null,
    qt: quantum ? {
      state: enumValue(quantum.state, 'QUANTUM_TRAVEL_STATE_'),
      spool: number(get(quantum, 'spool_ratio')), calib: number(get(quantum, 'calibration_ratio')),
      dest: text(get(quantum.destination, 'display_name')),
      eta: number(get(quantum, 'eta_seconds')), dist: number(get(quantum, 'remaining_distance_m')),
    } : null,
    flight: projectFlight(state.flight),
  };
}

const weaponSettings = ['precision_lines', 'staggered_fire', 'use_lag_pips', 'use_single_pips',
  'use_fading_pips', 'magnified_ui', 'fallback_convergence_distance', 'gimbals_locked'];

function projectWeapons(frame) {
  const { settings } = frame;
  const cm = {};
  for (const countermeasure of list(frame.countermeasures)) {
    const kind = enumValue(countermeasure.type, 'COUNTERMEASURE_TYPE_');
    if (kind === 'decoy' || kind === 'noise') cm[kind] = (cm[kind] ?? 0) + number(countermeasure.amount, 0);
  }
  return {
    preset: number(get(frame, 'preset_index'), 0), presetName: text(get(frame, 'preset_name')),
    list: list(frame.weapons).map(weapon => ({ name: text(weapon.name), powered: get(weapon, 'is_powered') === true,
      ready: get(weapon, 'ready_to_fire') === true, inPreset: get(weapon, 'contained_in_preset') === true })),
    cm, gimbalsLocked: settings ? get(settings, 'gimbals_locked') === true : null,
    settings: settings ? Object.fromEntries(weaponSettings.map(key => [key, get(settings, key) === true])) : null,
  };
}

function projectGame(game) {
  return {
    state: enumValue(game.state, 'GAME_STATE_'), menuOpen: get(game, 'menu_open') === true,
    mode: text(get(game, 'game_mode')), fps: number(game.debug?.fps), ping: number(get(game.debug?.network, 'ping_ms')),
  };
}

/** A separate projector per telemetry connection preserves revision-only contract updates. */
export function createDirectTelemetryProjector() {
  let revision = null;
  let tracked = null;
  let recentEvents = [];

  return function project(frame) {
    if (!frame || !(frame.header || frame.game || frame.actor || frame.vehicle || frame.weapons)) {
      revision = null;
      tracked = null;
      recentEvents = [];
      return { telemetry: { status: 'waiting' }, live: {}, events: [] };
    }

    const contract = get(frame.actor?.state, 'tracked_contract');
    const nextRevision = contract ? contract.revision ?? 0 : null;
    if (nextRevision !== revision) {
      revision = nextRevision;
      tracked = null;
    }
    if (contract?.details) tracked = projectContract(contract.details);

    const live = {};
    if (frame.actor) live.actor = projectActor(frame.actor, tracked);
    if (frame.vehicle?.state && !['on_foot', 'eva'].includes(live.actor?.locomotion)) live.vehicle = projectVehicle(frame.vehicle);
    if (frame.weapons) live.weapons = projectWeapons(frame.weapons);
    if (frame.game) live.game = projectGame(frame.game);

    const now = Date.now();
    const frameTime = number(get(frame.header, 'game_time_unix_ms'), now);
    recentEvents = recentEvents.filter(event => event.receivedAt > now - 10000);
    for (const event of list(frame.events?.events)) {
      const type = enumValue(event.type, 'GAME_EVENT_TYPE_');
      if (type && type !== 'unspecified' && !recentEvents.some(item => item.t === frameTime && item.type === type)) {
        recentEvents.push({ type, t: frameTime, receivedAt: now });
      }
    }
    return {
      telemetry: { status: 'live', build: '5.0' }, build: 'live', live,
      handle: live.actor?.name || null,
      shard: text(get(frame.game?.debug, 'shard_name')) || text(get(frame.game?.debug, 'shard_id')) || null,
      events: recentEvents.map(({ type, t }) => ({ type, t })),
    };
  };
}

export function projectDirectTelemetry(frame) {
  return createDirectTelemetryProjector()(frame);
}
