const canvas = document.getElementById("simCanvas");
const ctx = canvas.getContext("2d");

const nodes = {
  nsCars: document.getElementById("nsCars"),
  nsApproaching: document.getElementById("nsApproaching"),
  nsWait: document.getElementById("nsWait"),
  nsAvg: document.getElementById("nsAvg"),
  ewCars: document.getElementById("ewCars"),
  ewApproaching: document.getElementById("ewApproaching"),
  ewWait: document.getElementById("ewWait"),
  ewAvg: document.getElementById("ewAvg"),
  currentGreen: document.getElementById("currentGreen"),
  greenElapsed: document.getElementById("greenElapsed"),
  suggestedAction: document.getElementById("suggestedAction"),
  decisionText: document.getElementById("decisionText"),
  decisionReason: document.getElementById("decisionReason"),
  phaseTimer: document.getElementById("phaseTimer"),
  intensityInput: document.getElementById("intensityInput"),
  intensityValue: document.getElementById("intensityValue"),
  toggleController: document.getElementById("toggleController"),
  enableAi: document.getElementById("enableAi"),
  keepPhase: document.getElementById("keepPhase"),
  switchPhase: document.getElementById("switchPhase"),
};

const WORLD_SIZE = 900;
const CENTER = WORLD_SIZE / 2;
const ROAD_HALF = 82;
const LANE_OFFSET = 24;
const CAR_LENGTH = 34;
const CAR_WIDTH = 19;
const FOLLOW_GAP = 18;
const BRAKE_ZONE = 140;
const MIN_GREEN_TIME = 8;
const MAX_GREEN_TIME = 20;
const MAX_DT = 0.05;
const INCIDENT_ZONE = 64;
const APPROACH_ZONE = 280;

const COLORS = ["#e76f51", "#2a9d8f", "#457b9d", "#e9c46a", "#8d99ae", "#f28482"];

const laneSpecs = {
  north: {
    stream: "northSouth",
    laneCenter: { x: CENTER - LANE_OFFSET, y: 0 },
    direction: { x: 0, y: 1 },
    spawnMargin: 120,
    carLength: CAR_LENGTH,
    carWidth: CAR_WIDTH,
    stopCenter: { x: CENTER - LANE_OFFSET, y: CENTER - ROAD_HALF - CAR_LENGTH / 2 - 12 },
    exitProgress: WORLD_SIZE + 160,
  },
  south: {
    stream: "northSouth",
    laneCenter: { x: CENTER + LANE_OFFSET, y: WORLD_SIZE },
    direction: { x: 0, y: -1 },
    spawnMargin: 120,
    carLength: CAR_LENGTH,
    carWidth: CAR_WIDTH,
    stopCenter: { x: CENTER + LANE_OFFSET, y: CENTER + ROAD_HALF + CAR_LENGTH / 2 + 12 },
    exitProgress: WORLD_SIZE + 160,
  },
  west: {
    stream: "eastWest",
    laneCenter: { x: 0, y: CENTER + LANE_OFFSET },
    direction: { x: 1, y: 0 },
    spawnMargin: 120,
    carLength: CAR_LENGTH,
    carWidth: CAR_WIDTH,
    stopCenter: { x: CENTER - ROAD_HALF - CAR_LENGTH / 2 - 12, y: CENTER + LANE_OFFSET },
    exitProgress: WORLD_SIZE + 160,
  },
  east: {
    stream: "eastWest",
    laneCenter: { x: WORLD_SIZE, y: CENTER - LANE_OFFSET },
    direction: { x: -1, y: 0 },
    spawnMargin: 120,
    carLength: CAR_LENGTH,
    carWidth: CAR_WIDTH,
    stopCenter: { x: CENTER + ROAD_HALF + CAR_LENGTH / 2 + 12, y: CENTER - LANE_OFFSET },
    exitProgress: WORLD_SIZE + 160,
  },
};

Object.values(laneSpecs).forEach((lane) => {
  lane.stopProgress = distanceBetween(lane.laneCenter, lane.stopCenter);
});

const state = {
  cars: [],
  nextCarId: 1,
  trafficIntensity: 1,
  autoController: true,
  phase: "northSouth",
  phaseElapsed: 0,
  lights: {
    northSouth: "green",
    eastWest: "red",
  },
  spawnTimers: {
    north: 0.2,
    south: 1.7,
    west: 0.9,
    east: 2.3,
  },
  incident: {
    active: false,
    carId: null,
    timeRemaining: 0,
    cooldown: 10,
  },
  aiEnabled: false,
};

function distanceBetween(a, b) {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

function randomBetween(min, max) {
  return min + Math.random() * (max - min);
}

function pickCarColor() {
  return COLORS[Math.floor(Math.random() * COLORS.length)];
}

function getSpawnDelay(direction) {
  const ranges = {
    north: [1.8, 4.4],
    south: [2.4, 5.4],
    west: [1.7, 4.2],
    east: [2.2, 5.2],
  };
  const [min, max] = ranges[direction];
  return randomBetween(min, max) / state.trafficIntensity;
}

function createCar(direction) {
  const lane = laneSpecs[direction];

  state.cars.push({
    id: state.nextCarId++,
    direction,
    stream: lane.stream,
    progress: -lane.spawnMargin,
    speed: randomBetween(88, 118),
    currentSpeed: 0,
    maxAcceleration: randomBetween(70, 95),
    brakePower: randomBetween(110, 145),
    length: lane.carLength,
    width: lane.carWidth,
    color: pickCarColor(),
    waitingTime: 0,
    isWaiting: false,
    hasCrossed: false,
    inIncident: false,
  });
}

function canSpawn(direction) {
  const laneCars = state.cars
    .filter((car) => car.direction === direction)
    .sort((a, b) => a.progress - b.progress);

  if (laneCars.length === 0) {
    return true;
  }

  return laneCars[0].progress > CAR_LENGTH + FOLLOW_GAP + 18;
}

function updateSpawning(dt) {
  Object.keys(state.spawnTimers).forEach((direction) => {
    state.spawnTimers[direction] -= dt;
    if (state.spawnTimers[direction] > 0) {
      return;
    }

    if (canSpawn(direction)) {
      createCar(direction);
      state.spawnTimers[direction] = getSpawnDelay(direction);
    } else {
      state.spawnTimers[direction] = 0.45;
    }
  });
}

function orderedLaneCars(direction) {
  return state.cars
    .filter((car) => car.direction === direction)
    .sort((a, b) => b.progress - a.progress);
}

function shouldSlowForRed(car, lane) {
  if (car.hasCrossed) {
    return false;
  }

  const blockedBySignal = state.lights[car.stream] === "red";
  const blockedByCrossTraffic = isIntersectionBlockedFor(car.stream);
  if (!blockedBySignal && !blockedByCrossTraffic) {
    return false;
  }

  const distanceToStop = lane.stopProgress - car.progress;
  return distanceToStop <= BRAKE_ZONE;
}

function targetSpeedForLeadCar(car, lane) {
  let desired = car.inIncident ? car.speed * 0.35 : car.speed;

  if (shouldSlowForRed(car, lane)) {
    const distanceToStop = lane.stopProgress - car.progress;
    if (distanceToStop <= 0) {
      desired = 0;
    } else {
      const ratio = Math.max(0, Math.min(1, distanceToStop / BRAKE_ZONE));
      desired = Math.max(8, desired * ratio);
    }
  }

  return desired;
}

function updateLaneCars(direction, dt) {
  const lane = laneSpecs[direction];
  const cars = orderedLaneCars(direction);

  cars.forEach((car, index) => {
    let desiredSpeed = targetSpeedForLeadCar(car, lane);

    if (index > 0) {
      const frontCar = cars[index - 1];
      const availableGap = frontCar.progress - car.progress - frontCar.length - FOLLOW_GAP;

      if (availableGap <= 0) {
        desiredSpeed = 0;
      } else if (availableGap < BRAKE_ZONE) {
        const followRatio = Math.max(0, Math.min(1, availableGap / BRAKE_ZONE));
        desiredSpeed = Math.min(desiredSpeed, Math.max(6, car.speed * followRatio));
      }
    }

    if (desiredSpeed > car.currentSpeed) {
      car.currentSpeed = Math.min(desiredSpeed, car.currentSpeed + car.maxAcceleration * dt);
    } else {
      car.currentSpeed = Math.max(desiredSpeed, car.currentSpeed - car.brakePower * dt);
    }

    let nextProgress = car.progress + car.currentSpeed * dt;

    if (!car.hasCrossed && (state.lights[car.stream] === "red" || isIntersectionBlockedFor(car.stream))) {
      nextProgress = Math.min(nextProgress, lane.stopProgress);
    }

    if (index > 0) {
      const frontCar = cars[index - 1];
      const maxProgress = frontCar.progress - frontCar.length - FOLLOW_GAP;
      nextProgress = Math.min(nextProgress, maxProgress);
    }

    const moved = nextProgress - car.progress;
    car.progress = nextProgress;
    if (car.progress > lane.stopProgress + 25) {
      car.hasCrossed = true;
    }

    car.isWaiting = !car.hasCrossed && car.currentSpeed < 4;
    if (car.isWaiting) {
      car.waitingTime += dt;
    }

    if (moved < 0.01) {
      car.currentSpeed = 0;
    }
  });
}

function positionFromProgress(direction, progress) {
  const lane = laneSpecs[direction];
  return {
    x: lane.laneCenter.x + lane.direction.x * progress,
    y: lane.laneCenter.y + lane.direction.y * progress,
  };
}

function removeExitedCars() {
  state.cars = state.cars.filter((car) => {
    const lane = laneSpecs[car.direction];
    const keep = car.progress <= lane.exitProgress;
    if (!keep && state.incident.carId === car.id) {
      clearIncident();
    }
    return keep;
  });
}

function isInIntersection(car) {
  const pos = positionFromProgress(car.direction, car.progress);
  return Math.abs(pos.x - CENTER) < INCIDENT_ZONE && Math.abs(pos.y - CENTER) < INCIDENT_ZONE;
}

function isIntersectionBlockedFor(stream) {
  return state.cars.some((car) => car.stream !== stream && isInIntersection(car));
}

function clearIncident() {
  const target = state.cars.find((car) => car.id === state.incident.carId);
  if (target) {
    target.inIncident = false;
  }
  state.incident.active = false;
  state.incident.carId = null;
  state.incident.timeRemaining = 0;
  state.incident.cooldown = randomBetween(9, 16);
}

function updateIncident(dt) {
  const incident = state.incident;

  if (incident.active) {
    incident.timeRemaining -= dt;
    const target = state.cars.find((car) => car.id === incident.carId);

    if (!target || incident.timeRemaining <= 0 || !isInIntersection(target)) {
      clearIncident();
    }
    return;
  }

  incident.cooldown -= dt;
  if (incident.cooldown > 0) {
    return;
  }

  const candidates = state.cars.filter((car) => car.hasCrossed && isInIntersection(car));
  if (candidates.length === 0) {
    return;
  }

  const target = candidates[Math.floor(Math.random() * candidates.length)];
  target.inIncident = true;
  incident.active = true;
  incident.carId = target.id;
  incident.timeRemaining = randomBetween(2.5, 4.2);
}

function collectLaneMetrics(stream) {
  const waitingCars = state.cars.filter((car) => car.stream === stream && car.isWaiting);
  const approachingCars = state.cars.filter((car) => {
    if (car.stream !== stream || car.hasCrossed) {
      return false;
    }
    const lane = laneSpecs[car.direction];
    const distanceToStop = lane.stopProgress - car.progress;
    return distanceToStop > 0 && distanceToStop <= APPROACH_ZONE;
  });
  const totalWaitingTime = waitingCars.reduce((sum, car) => sum + car.waitingTime, 0);

  return {
    waitingCars: waitingCars.length,
    approachingCars: approachingCars.length,
    totalWaitingTime: Number(totalWaitingTime.toFixed(2)),
    averageWaitingTime: waitingCars.length
      ? Number((totalWaitingTime / waitingCars.length).toFixed(2))
      : 0,
  };
}

function getModelInput() {
  return {
    northSouth: collectLaneMetrics("northSouth"),
    eastWest: collectLaneMetrics("eastWest"),
    currentGreen: state.phase,
    greenElapsedTime: Number(state.phaseElapsed.toFixed(2)),
  };
}

function decideSignalAction(metrics) {
  const activeKey = metrics.currentGreen;
  const otherKey = activeKey === "northSouth" ? "eastWest" : "northSouth";
  const activePressure =
    metrics[activeKey].waitingCars * 1.1 +
    metrics[activeKey].approachingCars * 0.75 +
    metrics[activeKey].totalWaitingTime * 0.12;
  const otherPressure =
    metrics[otherKey].waitingCars * 1.4 +
    metrics[otherKey].approachingCars * 0.6 +
    metrics[otherKey].totalWaitingTime * 0.18;

  if (metrics.greenElapsedTime < MIN_GREEN_TIME) {
    return "keep";
  }

  if (metrics.greenElapsedTime >= MAX_GREEN_TIME) {
    return "switch";
  }

  return otherPressure > activePressure * 1.08 ? "switch" : "keep";
}

function setPhase(stream, reason) {
  state.phase = stream;
  state.phaseElapsed = 0;
  state.lights.northSouth = stream === "northSouth" ? "green" : "red";
  state.lights.eastWest = stream === "eastWest" ? "green" : "red";
  nodes.decisionText.textContent = stream === "northSouth" ? "North-South green" : "East-West green";
  nodes.decisionReason.textContent = reason;
}

function refreshMetrics() {
  const metrics = getModelInput();

  nodes.nsCars.textContent = String(metrics.northSouth.waitingCars);
  nodes.nsApproaching.textContent = String(metrics.northSouth.approachingCars);
  nodes.nsWait.textContent = `${metrics.northSouth.totalWaitingTime.toFixed(1)} s`;
  nodes.nsAvg.textContent = `${metrics.northSouth.averageWaitingTime.toFixed(1)} s`;
  nodes.ewCars.textContent = String(metrics.eastWest.waitingCars);
  nodes.ewApproaching.textContent = String(metrics.eastWest.approachingCars);
  nodes.ewWait.textContent = `${metrics.eastWest.totalWaitingTime.toFixed(1)} s`;
  nodes.ewAvg.textContent = `${metrics.eastWest.averageWaitingTime.toFixed(1)} s`;
  nodes.currentGreen.textContent = metrics.currentGreen === "northSouth" ? "North-South" : "East-West";
  nodes.greenElapsed.textContent = `${metrics.greenElapsedTime.toFixed(1)} s`;
  nodes.suggestedAction.textContent = decideSignalAction(metrics) === "switch" ? "Switch" : "Keep";

  return metrics;
}

function updateController(dt) {
  state.phaseElapsed += dt;
  const metrics = refreshMetrics();
  const timeLeft = Math.max(0, MAX_GREEN_TIME - state.phaseElapsed);
  nodes.phaseTimer.textContent = `Max switch in ${timeLeft.toFixed(1)} s`;

  if (!state.autoController) {
    return;
  }

  const action = decideSignalAction(metrics);
  if (action !== "switch") {
    return;
  }

  const nextPhase = state.phase === "northSouth" ? "eastWest" : "northSouth";
  setPhase(nextPhase, "Adaptive baseline controller switched because the other side has higher traffic pressure.");
}

function drawBackground() {
  ctx.clearRect(0, 0, WORLD_SIZE, WORLD_SIZE);

  const gradient = ctx.createLinearGradient(0, 0, 0, WORLD_SIZE);
  gradient.addColorStop(0, "#a8c49e");
  gradient.addColorStop(1, "#90ab87");
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, WORLD_SIZE, WORLD_SIZE);

  ctx.fillStyle = "#2f3438";
  ctx.fillRect(0, CENTER - ROAD_HALF, WORLD_SIZE, ROAD_HALF * 2);
  ctx.fillRect(CENTER - ROAD_HALF, 0, ROAD_HALF * 2, WORLD_SIZE);

  ctx.strokeStyle = "#f3e68a";
  ctx.lineWidth = 4;
  ctx.setLineDash([24, 20]);

  ctx.beginPath();
  ctx.moveTo(0, CENTER);
  ctx.lineTo(WORLD_SIZE, CENTER);
  ctx.stroke();

  ctx.beginPath();
  ctx.moveTo(CENTER, 0);
  ctx.lineTo(CENTER, WORLD_SIZE);
  ctx.stroke();

  ctx.setLineDash([]);
  ctx.strokeStyle = "rgba(255,255,255,0.2)";
  ctx.lineWidth = 3;
  ctx.strokeRect(CENTER - ROAD_HALF, CENTER - ROAD_HALF, ROAD_HALF * 2, ROAD_HALF * 2);

  drawRoadLabel("North-South", CENTER, 74, 0);
  drawRoadLabel("East-West", 106, CENTER - ROAD_HALF - 28, 0);
}

function drawRoadLabel(text, x, y, rotation) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(rotation);
  ctx.font = "700 28px Segoe UI";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillStyle = "rgba(255,255,255,0.92)";
  ctx.strokeStyle = "rgba(47, 52, 56, 0.55)";
  ctx.lineWidth = 6;
  ctx.strokeText(text, 0, 0);
  ctx.fillText(text, 0, 0);
  ctx.restore();
}

function drawTrafficLights() {
  drawLightBox(CENTER - ROAD_HALF - 70, CENTER - ROAD_HALF - 24, state.lights.northSouth === "green");
  drawLightBox(CENTER + ROAD_HALF + 48, CENTER + ROAD_HALF - 42, state.lights.northSouth === "green");
  drawLightBox(CENTER - ROAD_HALF - 24, CENTER + ROAD_HALF + 48, state.lights.eastWest === "green", true);
  drawLightBox(CENTER + ROAD_HALF - 42, CENTER - ROAD_HALF - 70, state.lights.eastWest === "green", true);
}

function drawLightBox(x, y, isGreen, vertical = false) {
  const width = vertical ? 22 : 54;
  const height = vertical ? 54 : 22;
  ctx.fillStyle = "#1f2327";
  roundRect(x, y, width, height, 10);
  ctx.fill();

  if (vertical) {
    drawLamp(x + 11, y + 14, !isGreen ? "#f05d5e" : "rgba(255,255,255,0.15)");
    drawLamp(x + 11, y + 40, isGreen ? "#2bb86a" : "rgba(255,255,255,0.15)");
  } else {
    drawLamp(x + 14, y + 11, !isGreen ? "#f05d5e" : "rgba(255,255,255,0.15)");
    drawLamp(x + 40, y + 11, isGreen ? "#2bb86a" : "rgba(255,255,255,0.15)");
  }
}

function drawLamp(x, y, color) {
  ctx.beginPath();
  ctx.fillStyle = color;
  ctx.arc(x, y, 6, 0, Math.PI * 2);
  ctx.fill();
}

function drawCars() {
  state.cars.forEach((car) => {
    const pos = positionFromProgress(car.direction, car.progress);
    const isVertical = car.direction === "north" || car.direction === "south";
    const length = isVertical ? CAR_WIDTH : CAR_LENGTH;
    const width = isVertical ? CAR_LENGTH : CAR_WIDTH;

    ctx.save();
    ctx.translate(pos.x, pos.y);
    if (isVertical) {
      ctx.rotate(Math.PI / 2);
    }

    ctx.fillStyle = car.inIncident ? "#ef9f43" : car.color;
    roundRect(-CAR_LENGTH / 2, -CAR_WIDTH / 2, CAR_LENGTH, CAR_WIDTH, 8);
    ctx.fill();

    ctx.fillStyle = "rgba(210, 236, 255, 0.9)";
    roundRect(-12, -8, 10, 16, 3);
    ctx.fill();
    roundRect(2, -8, 10, 16, 3);
    ctx.fill();

    if (car.inIncident) {
      ctx.strokeStyle = "#fff3d6";
      ctx.lineWidth = 2;
      roundRect(-CAR_LENGTH / 2, -CAR_WIDTH / 2, CAR_LENGTH, CAR_WIDTH, 8);
      ctx.stroke();
    }

    ctx.restore();
  });
}

function roundRect(x, y, width, height, radius) {
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.lineTo(x + width - radius, y);
  ctx.quadraticCurveTo(x + width, y, x + width, y + radius);
  ctx.lineTo(x + width, y + height - radius);
  ctx.quadraticCurveTo(x + width, y + height, x + width - radius, y + height);
  ctx.lineTo(x + radius, y + height);
  ctx.quadraticCurveTo(x, y + height, x, y + height - radius);
  ctx.lineTo(x, y + radius);
  ctx.quadraticCurveTo(x, y, x + radius, y);
  ctx.closePath();
}

function render() {
  drawBackground();
  drawTrafficLights();
  drawCars();
}

function bindControls() {
  nodes.intensityInput.addEventListener("input", (event) => {
    state.trafficIntensity = Number(event.target.value);
    nodes.intensityValue.textContent = `${state.trafficIntensity.toFixed(1)}x`;
  });

  nodes.toggleController.addEventListener("click", () => {
    state.autoController = !state.autoController;
    nodes.toggleController.textContent = state.autoController ? "Enabled" : "Disabled";
    nodes.decisionReason.textContent = state.autoController
      ? "Baseline rule controller is active."
      : "Auto controller disabled. Manual testing mode is active.";
  });

  nodes.enableAi.addEventListener("click", () => {
    state.aiEnabled = !state.aiEnabled;
    nodes.enableAi.textContent = state.aiEnabled ? "AI Enabled" : "Enable AI";
    nodes.decisionReason.textContent = state.aiEnabled
      ? "AI mode is enabled. Connect your backend to start using model decisions."
      : "AI mode is disabled. Baseline simulation mode is active.";
  });

  nodes.keepPhase.addEventListener("click", () => {
    state.phaseElapsed = 0;
    nodes.decisionReason.textContent = "Manual override kept the current green phase.";
  });

  nodes.switchPhase.addEventListener("click", () => {
    const nextPhase = state.phase === "northSouth" ? "eastWest" : "northSouth";
    setPhase(nextPhase, "Manual override switched the phase.");
  });
}

window.trafficSimulationAPI = {
  getMetrics: getModelInput,
  applyAction(action, reason = "External model provided a signal action.") {
    if (action !== "keep" && action !== "switch") {
      throw new Error('Action must be "keep" or "switch".');
    }
    if (action === "switch") {
      const nextPhase = state.phase === "northSouth" ? "eastWest" : "northSouth";
      setPhase(nextPhase, reason);
      return;
    }
    state.phaseElapsed = 0;
    nodes.decisionReason.textContent = reason;
  },
  setAutoController(enabled) {
    state.autoController = Boolean(enabled);
    nodes.toggleController.textContent = state.autoController ? "Enabled" : "Disabled";
  },
};

let lastFrame = performance.now();

function tick(now) {
  const dt = Math.min((now - lastFrame) / 1000, MAX_DT);
  lastFrame = now;

  updateSpawning(dt);
  updateIncident(dt);
  updateLaneCars("north", dt);
  updateLaneCars("south", dt);
  updateLaneCars("west", dt);
  updateLaneCars("east", dt);
  removeExitedCars();
  updateController(dt);
  render();

  requestAnimationFrame(tick);
}

bindControls();
setPhase("northSouth", "Adaptive baseline controller is active.");
refreshMetrics();
render();
requestAnimationFrame(tick);
