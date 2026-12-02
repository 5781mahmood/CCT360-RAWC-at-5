let canvas;
let ctx;
let line;
let room;
let roomSound;
let clank;
let clip;
let state = "door";
let door = { x: 0, y: 0, w: 120, h: 220 };
let doorOpen = 0.45;
let stations = [];
let people = [];
let selected = 0;
let activeStation = -1;
let spotsLeft = 0;
let secondsLeft = 20;
let setTimer = null;
let stealTimer = null;
let fillTimer = null;
let fills = 0;
let animId = null;
let fanAngle = 0;
let heard = false;
let exitBox = null;
let startList = null;

const backup = [
  { name: "Bench", taken: true },
  { name: "Squat rack", taken: true },
  { name: "Dumbbells", taken: false },
  { name: "Cable", taken: false },
  { name: "Treadmill", taken: false },
  { name: "Mats", taken: false }
];

// Grabs the page pieces, starts the room, and draws the first frames.
function init() {
  canvas = document.getElementById("gym");
  ctx = canvas.getContext("2d");
  line = document.getElementById("line");
  room = document.getElementById("room");
  roomSound = document.getElementById("room-sound");
  clank = document.getElementById("clank");
  clip = document.getElementById("clip");
  canvas.addEventListener("click", canvasClick);
  document.addEventListener("keydown", keyMove);
  roomSound.addEventListener("ended", replayRoom);
  onResize();
  applyFloor(backup);
  loadFloor();
  animId = requestAnimationFrame(animate);
}

// Stacks the sentence under the canvas when the window is narrow.
function narrowLayout() {
  if (window.innerWidth < 700) {
    room.className = "narrow";
  } else {
    room.className = "";
  }
}

// Makes the canvas pixel grid match the size it takes up on screen.
function sizeCanvas() {
  canvas.width = canvas.clientWidth;
  canvas.height = canvas.clientHeight;
}

// Puts the door in the middle once the canvas size is known.
function placeDoor() {
  door.x = canvas.width / 2 - door.w / 2;
  door.y = canvas.height / 2 - door.h / 2;
}

// Copies station names onto the drawing list and drops a few people in.
function applyFloor(list) {
  startList = list;
  stations = [];
  let i;
  for (i = 0; i < list.length; i++) {
    let spot = {};
    spot.name = list[i].name;
    spot.taken = list[i].taken;
    spot.x = 0;
    spot.y = 0;
    spot.w = 0;
    spot.h = 0;
    stations.push(spot);
  }
  placeStations();
  people = [];
  for (i = 0; i < 4; i++) {
    addPerson();
  }
  countOpen();
  setLoudness();
}

// Lays the six stations out in two rows, with a gap between them for people.
function placeStations() {
  let col = 0;
  let row = 0;
  let gapX = 18;
  let gapY = 56;
  let marginX = 28;
  let top = 64;
  let bottom = 44;
  let w = (canvas.width - marginX * 2 - gapX * 2) / 3;
  let h = (canvas.height - top - bottom - gapY) / 2;
  let y0;
  let i;
  if (w < 36) {
    w = 36;
  }
  if (h > 150) {
    h = 150;
  }
  if (h < 46) {
    h = 46;
  }
  y0 = top + (canvas.height - top - bottom - (h * 2 + gapY)) / 2;
  if (y0 < top) {
    y0 = top;
  }
  for (i = 0; i < stations.length; i++) {
    stations[i].w = w;
    stations[i].h = h;
    stations[i].x = marginX + col * (w + gapX);
    stations[i].y = y0 + row * (h + gapY);
    col = col + 1;
    if (col === 3) {
      col = 0;
      row = row + 1;
    }
  }
}

// Stands the people in the aisle between the two rows, not on the stations.
function placePeople() {
  let i;
  let aisleY;
  let span;
  if (stations.length < 3) {
    return;
  }
  aisleY = stations[0].y + stations[0].h + 18;
  span = canvas.width - 80;
  if (span < 40) {
    span = 40;
  }
  for (i = 0; i < people.length; i++) {
    people[i].x = 40 + (i * 55) % span;
    people[i].y = aisleY + (i % 2) * 12;
  }
}

// Counts stations that nobody is using yet.
function countOpen() {
  let i;
  let n = 0;
  for (i = 0; i < stations.length; i++) {
    if (stations[i].taken === false) {
      n = n + 1;
    }
  }
  spotsLeft = n;
}

// Loads the starting layout. Keeps the backup list if the file fails.
async function loadFloor() {
  try {
    const response = await fetch("data/floor.json");
    if (!response.ok) {
      throw new Error("Request failed");
    }
    const data = await response.json();
    if (state === "door" && fills === 0) {
      applyFloor(data.stations);
    }
  } catch (error) {
    console.error("Error:", error);
  }
}

// Starts the timer that keeps letting more people in.
function startFill() {
  if (fillTimer !== null) {
    return;
  }
  fillTimer = setInterval(fillRoom, 8000);
}

// Stops new people from coming in once the room is full.
function stopFill() {
  if (fillTimer !== null) {
    clearInterval(fillTimer);
    fillTimer = null;
  }
}

// Every few seconds, one more person walks in and takes an open spot.
function fillRoom() {
  fills = fills + 1;
  if (people.length < 16) {
    addPerson();
  }
  if (spotsLeft > 0) {
    takeRandomOpen();
  }
  setLoudness();
  checkFull();
}

// Marks a random open station taken, and says so if you were looking at it.
function takeRandomOpen() {
  let open = [];
  let i;
  for (i = 0; i < stations.length; i++) {
    if (stations[i].taken === false) {
      open.push(i);
    }
  }
  if (open.length === 0) {
    return;
  }
  let pick = open[parseInt(Math.random() * open.length)];
  stations[pick].taken = true;
  countOpen();
  playClank();
  if (pick === selected) {
    clearTimeout(stealTimer);
    stealTimer = null;
    if (state !== "set" && state !== "door" && state !== "opening") {
      state = "bumped";
      line.innerHTML = "Someone grabbed the " + stations[pick].name + ".";
    }
  }
}

// Adds one person, then lines everyone up in the aisle.
function addPerson() {
  let person = {};
  person.x = 40;
  person.y = 40;
  person.r = 7;
  person.phase = Math.random() * 6;
  people.push(person);
  placePeople();
}

// Switches to the full-room sentence once nothing is left and you are inside.
function checkFull() {
  countOpen();
  if (spotsLeft > 0) {
    return;
  }
  stopFill();
  if (state === "floor" || state === "bumped") {
    state = "full";
    line.innerHTML = "Nothing left. Come back after 7.";
  }
}

// Clears the canvas and paints whichever scene you are in.
function draw(time) {
  if (!time) {
    time = 0;
  }
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  drawFloor();
  if (state === "door" || state === "opening" || state === "full" || state === "out") {
    drawDoor();
  } else {
    drawStations();
    drawPeople(time);
    drawBar();
  }
  drawFan();
}

// Paints the rubber floor, and a darker aisle once the stations exist.
function drawFloor() {
  let aisleTop;
  let aisleHeight;
  ctx.fillStyle = "#5c6166";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  if (stations.length < 4) {
    return;
  }
  if (state === "door" || state === "opening" || state === "full" || state === "out") {
    return;
  }
  aisleTop = stations[0].y + stations[0].h;
  aisleHeight = stations[3].y - aisleTop;
  if (aisleHeight < 8) {
    return;
  }
  ctx.fillStyle = "#454a50";
  ctx.fillRect(0, aisleTop, canvas.width, aisleHeight);
}

// Draws the doorway, the slab that swings wider, and a knob.
function drawDoor() {
  let openW = door.w * doorOpen;
  let knobX;
  if (openW < 16) {
    openW = 16;
  }
  ctx.strokeStyle = "#111111";
  ctx.strokeRect(door.x, door.y, door.w, door.h);
  ctx.fillStyle = "#1a1a1a";
  ctx.fillRect(door.x, door.y, openW, door.h);
  knobX = door.x + openW - 12;
  if (knobX < door.x + 8) {
    knobX = door.x + 8;
  }
  ctx.beginPath();
  ctx.fillStyle = "#d0d0d0";
  ctx.arc(knobX, door.y + door.h / 2, 4, 0, Math.PI * 2);
  ctx.fill();
}

// Draws each station. Red means taken. The light one is the one you have highlighted.
function drawStations() {
  let i;
  for (i = 0; i < stations.length; i++) {
    let s = stations[i];
    let looking = i === selected && (state === "floor" || state === "bumped");
    if (s.taken && looking) {
      ctx.fillStyle = "#a84848";
    } else if (s.taken) {
      ctx.fillStyle = "#7a3030";
    } else if (looking) {
      ctx.fillStyle = "#d9c27a";
    } else {
      ctx.fillStyle = "#6d7378";
    }
    ctx.fillRect(s.x, s.y, s.w, s.h);
    drawGear(i, s);
    ctx.strokeStyle = "#111111";
    ctx.strokeRect(s.x, s.y, s.w, s.h);
    if (state === "set" && i === activeStation) {
      ctx.strokeStyle = "#f2f2f2";
      ctx.strokeRect(s.x + 6, s.y + 6, s.w - 12, s.h - 12);
    }
  }
}

// Puts a simple piece of equipment inside each station so they are not identical.
function drawGear(index, s) {
  let padX = s.x + s.w * 0.18;
  let padY = s.y + s.h * 0.35;
  let padW = s.w * 0.64;
  let padH = s.h * 0.28;
  ctx.fillStyle = "#243044";
  if (index === 0) {
    ctx.fillRect(padX, padY, padW, padH);
  } else if (index === 1) {
    ctx.fillRect(s.x + s.w * 0.22, s.y + 10, 8, s.h - 20);
    ctx.fillRect(s.x + s.w * 0.72, s.y + 10, 8, s.h - 20);
  } else if (index === 2) {
    ctx.beginPath();
    ctx.arc(s.x + s.w * 0.35, s.y + s.h * 0.5, 8, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(s.x + s.w * 0.65, s.y + s.h * 0.5, 8, 0, Math.PI * 2);
    ctx.fill();
  } else if (index === 3) {
    ctx.fillRect(s.x + s.w * 0.48, s.y + 12, 4, s.h - 24);
  } else if (index === 4) {
    ctx.fillRect(padX, s.y + s.h * 0.55, padW, padH);
  } else {
    ctx.fillStyle = "#3d4a38";
    ctx.fillRect(s.x + 10, s.y + s.h * 0.62, s.w - 20, s.h * 0.22);
  }
}

// Draws the people and makes each one pulse a little.
function drawPeople(time) {
  let i;
  for (i = 0; i < people.length; i++) {
    let p = people[i];
    let pulse = Math.sin(time * 0.005 + p.phase) * 2;
    let radius = p.r + pulse;
    if (radius < 3) {
      radius = 3;
    }
    ctx.beginPath();
    ctx.fillStyle = "#1a1a1a";
    ctx.arc(p.x, p.y, radius, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillRect(p.x - 4, p.y + radius - 1, 8, 9);
  }
}

// Spins two blades around a hub in the top corner.
function drawFan() {
  ctx.save();
  ctx.translate(canvas.width - 42, 42);
  ctx.rotate(fanAngle);
  ctx.fillStyle = "#2c2c2c";
  ctx.fillRect(-3, -16, 6, 32);
  ctx.fillRect(-16, -3, 32, 6);
  ctx.restore();
  ctx.beginPath();
  ctx.fillStyle = "#111111";
  ctx.arc(canvas.width - 42, 42, 5, 0, Math.PI * 2);
  ctx.fill();
}

// Draws the bar that shrinks while your set is counting down.
function drawBar() {
  let w;
  if (state !== "set") {
    return;
  }
  w = (secondsLeft / 20) * (canvas.width - 40);
  if (w < 0) {
    w = 0;
  }
  ctx.fillStyle = "#e6c15a";
  ctx.fillRect(20, canvas.height - 32, w, 10);
}

// Moves the door and the fan, then asks the browser for the next frame.
function animate(time) {
  if (state === "opening") {
    doorOpen = doorOpen + 0.012;
    if (doorOpen >= 1) {
      doorOpen = 1;
      enterFloor();
    }
  }
  fanAngle = fanAngle + 0.04;
  draw(time);
  animId = requestAnimationFrame(animate);
}

// After the door finishes opening, shows the floor or tells you it is full.
function enterFloor() {
  countOpen();
  if (spotsLeft === 0) {
    state = "full";
    stopFill();
    line.innerHTML = "Nothing left. Come back after 7.";
    return;
  }
  state = "floor";
  pickFirstOpen();
  sayStation();
  armSteal();
  startFill();
}

// Points the highlight at the first station that is still open.
function pickFirstOpen() {
  let i;
  for (i = 0; i < stations.length; i++) {
    if (stations[i].taken === false) {
      selected = i;
      return;
    }
  }
  selected = 0;
}

// Writes the name of the station you are on, and whether it is open.
function sayStation() {
  if (stations.length === 0) {
    return;
  }
  if (stations[selected].taken) {
    line.innerHTML = stations[selected].name + " is taken.";
  } else {
    line.innerHTML = stations[selected].name + " is open. Take it or someone else will.";
  }
}

// Turns a mouse event into a point on the canvas grid.
function pointFromClick(e) {
  let rect = canvas.getBoundingClientRect();
  let spot = {};
  if (rect.width === 0 || rect.height === 0) {
    spot.x = 0;
    spot.y = 0;
    return spot;
  }
  spot.x = (e.clientX - rect.left) * (canvas.width / rect.width);
  spot.y = (e.clientY - rect.top) * (canvas.height / rect.height);
  return spot;
}

// Returns the station index under a point, or -1 if you missed them all.
function hitStation(x, y) {
  let i;
  for (i = 0; i < stations.length; i++) {
    let s = stations[i];
    if (x >= s.x && x <= s.x + s.w && y >= s.y && y <= s.y + s.h) {
      return i;
    }
  }
  return -1;
}

// Opens the door, or claims the station you clicked.
function canvasClick(e) {
  let spot = pointFromClick(e);
  let onDoor;
  let index;
  if (state === "door") {
    onDoor = spot.x >= door.x && spot.x <= door.x + door.w * doorOpen && spot.y >= door.y && spot.y <= door.y + door.h;
    if (onDoor) {
      playRoom();
      state = "opening";
      line.innerHTML = "Door's open. Don't just stand there.";
    }
    return;
  }
  if (state === "full" || state === "out") {
    onDoor = spot.x >= door.x && spot.x <= door.x + door.w * doorOpen && spot.y >= door.y && spot.y <= door.y + door.h;
    if (onDoor) {
      resetVisit();
    }
    return;
  }
  if (state === "floor" || state === "bumped") {
    index = hitStation(spot.x, spot.y);
    if (index !== -1) {
      selected = index;
      claimStation(index);
    }
  }
}

// Moves the highlight with the arrow keys and claims with Enter.
function keyMove(e) {
  if (state !== "floor" && state !== "bumped") {
    return;
  }
  if (e.key === "ArrowRight") {
    e.preventDefault();
    selected = selected + 1;
    if (selected >= stations.length) {
      selected = 0;
    }
    state = "floor";
    sayStation();
    armSteal();
  } else if (e.key === "ArrowLeft") {
    e.preventDefault();
    selected = selected - 1;
    if (selected < 0) {
      selected = stations.length - 1;
    }
    state = "floor";
    sayStation();
    armSteal();
  } else if (e.key === "Enter") {
    e.preventDefault();
    claimStation(selected);
  }
}

// Starts a set on an open station, or tells you someone is already there.
function claimStation(index) {
  if (index < 0 || index >= stations.length) {
    return;
  }
  selected = index;
  if (stations[index].taken) {
    clearTimeout(stealTimer);
    stealTimer = null;
    state = "bumped";
    line.innerHTML = "Someone's already on it.";
    return;
  }
  startSet(index);
}

// Plays the clip and starts the 20 second countdown for this station.
function startSet(index) {
  clearTimeout(stealTimer);
  stealTimer = null;
  stations[index].taken = true;
  activeStation = index;
  countOpen();
  state = "set";
  secondsLeft = 20;
  line.innerHTML = "You got the " + stations[index].name + ". 20 seconds, then get off.";
  clip.style.display = "block";
  clip.currentTime = 0;
  setLoudness();
  clip.play();
  clearInterval(setTimer);
  setTimer = setInterval(tickSet, 1000);
  checkFull();
}

// Counts the set down. At halfway it reveals the only way out.
function tickSet() {
  if (activeStation < 0 || activeStation >= stations.length) {
    clearInterval(setTimer);
    setTimer = null;
    return;
  }
  secondsLeft = secondsLeft - 1;
  if (secondsLeft <= 0) {
    finishSet("done");
    return;
  }
  if (secondsLeft === 10) {
    showExit();
  }
  line.innerHTML = stations[activeStation].name + ". " + secondsLeft + " seconds left.";
}

// Builds the done and quit buttons once, halfway through the set.
function showExit() {
  let doneBtn;
  let quitBtn;
  if (exitBox !== null) {
    return;
  }
  exitBox = document.createElement("div");
  exitBox.id = "exit";
  doneBtn = document.createElement("button");
  doneBtn.className = "exit-btn";
  doneBtn.innerHTML = "I'm done";
  doneBtn.addEventListener("click", finishDone);
  quitBtn = document.createElement("button");
  quitBtn.className = "exit-btn";
  quitBtn.innerHTML = "Forget it";
  quitBtn.addEventListener("click", finishQuit);
  exitBox.appendChild(doneBtn);
  exitBox.appendChild(quitBtn);
  room.appendChild(exitBox);
}

// Leaves because the set was finished.
function finishDone() {
  finishSet("done");
}

// Leaves early.
function finishQuit() {
  finishSet("quit");
}

// Stops the set, hides the clip, and writes the ending you earned.
function finishSet(how) {
  if (state === "out") {
    return;
  }
  stopTimers();
  hideClip();
  removeExit();
  state = "out";
  if (how === "done") {
    line.innerHTML = "Set's done. The room filled in behind you.";
  } else {
    line.innerHTML = "You left. It was full anyway.";
  }
}

// Pauses the clip and takes it off the page.
function hideClip() {
  clip.pause();
  clip.currentTime = 0;
  clip.style.display = "none";
}

// Removes the exit buttons if they are on the page.
function removeExit() {
  if (exitBox !== null) {
    room.removeChild(exitBox);
    exitBox = null;
  }
}

// Clears the countdown, the steal, and the crowd timer.
function stopTimers() {
  clearInterval(setTimer);
  setTimer = null;
  clearTimeout(stealTimer);
  stealTimer = null;
  stopFill();
}

// Puts the starting stations back and returns you to the door.
function resetVisit() {
  stopTimers();
  hideClip();
  removeExit();
  doorOpen = 0.45;
  state = "door";
  line.innerHTML = "RAWC weight room. It's packed. Push in anyway.";
  if (startList !== null) {
    applyFloor(startList);
  }
}

// If you sit on an open highlight, gives someone else a chance to take it.
function armSteal() {
  clearTimeout(stealTimer);
  stealTimer = null;
  if (state !== "floor") {
    return;
  }
  if (stations.length === 0 || stations[selected].taken) {
    return;
  }
  stealTimer = setTimeout(stealStation, 8000);
}

// Takes the station you were only looking at.
function stealStation() {
  stealTimer = null;
  if (state === "set" || stations.length === 0 || stations[selected].taken) {
    return;
  }
  stations[selected].taken = true;
  countOpen();
  playClank();
  state = "bumped";
  line.innerHTML = "Too slow. " + stations[selected].name + " is gone.";
  setLoudness();
  checkFull();
}

// Starts the room tone on the first click. Browsers block sound before that.
function playRoom() {
  if (heard) {
    return;
  }
  heard = true;
  setLoudness();
  roomSound.play();
}

// Restarts the room tone when the file reaches the end.
function replayRoom() {
  roomSound.currentTime = 0;
  roomSound.play();
}

// Plays the short hit when a station gets taken, after sound is allowed.
function playClank() {
  if (heard === false) {
    return;
  }
  clank.currentTime = 0;
  clank.play();
}

// Makes the room louder and the clip faster as more stations fill up.
function setLoudness() {
  let full = 0;
  let rate;
  if (stations.length > 0) {
    full = (stations.length - spotsLeft) / stations.length;
  }
  if (full < 0) {
    full = 0;
  }
  if (full > 1) {
    full = 1;
  }
  roomSound.volume = 0.25 + full * 0.75;
  rate = 1 + full;
  if (rate > 2) {
    rate = 2;
  }
  clip.playbackRate = rate;
}

// Rebuilds the layout when the window size changes.
function onResize() {
  narrowLayout();
  sizeCanvas();
  placeDoor();
  if (stations.length > 0) {
    placeStations();
    placePeople();
  }
}

window.onload = init;
window.onresize = onResize;
