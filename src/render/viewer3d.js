// src/render/viewer3d.js
import { moduleBoardThickness, frontThickness } from "../core/boardThickness.js";
import * as THREE from 'three';
import { resolveBackPanel, backThicknessOf, isBoardOverlayBack } from '../core/backPanel.js';
import { bottomSetbackOf, sideFloorExt } from '../engine/carcaseParts.js';
import { hangerGeometry, HANGER_818 } from '../core/hanger.js';
import { buildPlinthRuns } from '../engine/plinthRuns.js';
import { computeDimensions } from '../core/dimensions3d.js';
import { buildDimensionGroup } from './dimensions3d.js';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { state, DEFAULT_ROOM, frontBodyGap } from '../core/state.js';

import { calculateDrawerHoles } from '../core/drawerMath.js';
import { drawerSpec, drawerBaseY, isBottomOverlayFront } from '../core/drawerSpec.js';
import { calculateHinges, stackedHingeObstacles, SHELF_PIN_DROP, SHELF_PIN_OFFSETS } from '../core/hingeMath.js';
import { isFlap, flapHinges } from '../core/liftFlap.js';
import { dishwasherGeometry } from '../core/dishwasher.js';
import { recalculateLayout, getTraverseConfig, getWorldFootprint, clampModuleToRoom, getModuleBox } from '../core/layout.js';
import { buildZoneTree, moveSplit } from '../core/zoneTree.js';
import { scheduleCheckpoint } from '../core/history.js';
import { toggleInteriorEditor, renderInteriorEditorIfVisible } from '../ui/interiorEditor.js';

import { updateSidebar } from '../ui/sidebar.js';
import { worktopBoxes } from '../core/worktops.js';
import { getOpenings, openingBox } from '../core/openings.js';
import { roomWalls } from '../core/roomShape.js';
import { snapSidePanel } from '../core/sidePanelSnap.js';
import { snapModulePosition, sweepSelection, boxesOverlap, getSidePanelBox, dragGaps } from '../core/moduleDrag.js';
import { frontAllowance, getWallGap } from '../core/wallFill.js';
import { buildSnapGuides } from './snapGuides.js';
import { VIEW_DIRS, frameBox, flyCamera } from './cameraViews.js';
import { moveSelectionOf } from '../core/alignCommands.js';
import { clickSelection, groupMembers, pickedSelection } from '../core/groupSelection.js';
import { isolationSet, nextIsolation } from '../core/isolation.js';
import { refreshModuleInfoCard } from '../ui/moduleInfoPanel.js';
import { initPropertiesPanel } from '../ui/properties.js';
import { mats, disposeObject, createLabelSprite, addBox, addHole, addHardware, addHangerHole, addHangerPin, addLegsAndPlinth, isXrayMode, setXrayMode, colorMode, setColorMode, setMaterialPalette, highlightKey, setHighlightKey } from './meshBuilders.js';
import { renderCornerCabinet } from './cornerCabinet3d.js';
import { renderSlopeCabinet } from './slopeCabinet3d.js';
import { getBlindPanel, getBlindStile, blindGeometry, PARALLEL_PLATE_INSET } from '../core/blindCorner.js';
import { frontClearance } from '../core/autoClearance.js';
import { initMeasureTool, isMeasureActive, setMeasureButton, toggleMeasureMode, updateMeasureHover, handleMeasureClick, measureHoverMouse } from './measureTool.js';
import { showAlert } from "../utils/modal.js";
import { shelfStiffener } from '../core/shelfStiffener.js';
import { isOpenFlush } from '../core/openFlush.js';
import { projectDecorLegend, materialPaletteMap, horizontalPanelType } from '../core/decorColors.js';
import { getDecorPhoto, setDecorPhoto, photoFileToDataUrl } from './decorTextures.js';
import { saveDecorTextureToCloud, deleteDecorTextureFromCloud } from '../core/storage.js';
import { replaceMaterial } from '../core/materialReplace.js';
import { legendMaterialSuggestions } from '../core/materialCatalog.js';
import { attachCatalogSuggest } from '../ui/catalogSuggest.js';
import { escapeHtml } from '../utils/dom.js';

let alignMode = { active: false, sourceMod: null, sourceEl: null, banner: null };
let isFrontsVisible = true;
// Osobne przełączniki widoczności (pasek widoku): "Ukryj fronty" chowa tylko fronty szafek.
let isSidePanelsVisible = true; // boki dokładane
let isBlendsVisible = true;     // blendy
let isWorktopsVisible = true;   // blaty
// Etykiety z nazwami szafek unoszące się nad każdą z nich w 3D (zgłoszona
// potrzeba: przy wielu modułach nie dało się z widoku poznać, która szafka to
// która, bez klikania każdej po kolei) - stan zapamiętany, żeby nie trzeba było
// włączać na nowo po każdym przeładowaniu strony.
let showLabels = true;
try { showLabels = localStorage.getItem('viewerShowLabels') !== '0'; } catch (e) {}
let labelsGroup;
// Wymiary (przycisk „Wymiary”): łańcuchy wzdłuż ścian + zaznaczona szafka (core/dimensions3d.js).
let dimsGroup;
let showDims = false;
try { showDims = localStorage.getItem('viewerShowDims') === '1'; } catch (e) {}

// Linie pomocnicze przyciągania i odstępy - tylko w trakcie przeciągania (render/snapGuides.js).
let guidesGroup;
function clearSnapGuides() {
  if (!guidesGroup) return;
  while (guidesGroup.children.length > 0) {
    const old = guidesGroup.children[0];
    guidesGroup.remove(old);
    disposeObject(old);
  }
}
function showSnapGuides(guides, selBoxes, otherBoxes) {
  clearSnapGuides();
  if (!guidesGroup) return;
  buildSnapGuides(guides, dragGaps(selBoxes, otherBoxes, getRoom()), selBoxes, guidesGroup);
}

// Próg przyciągania w mm: ok. 12 px ekranu przy bieżącym zbliżeniu (z bliska mały, żeby
// dało się postawić szafkę tuż obok bez przyklejania), najwyżej SNAP_DIST. Ctrl = bez przyciągania.
function dragSnapDist(e, point) {
  if (e.ctrlKey || e.metaKey) return 0;
  if (!camera || !camera.isPerspectiveCamera) return SNAP_DIST;
  const h = renderer.domElement.clientHeight || 1;
  const mmPerPx = 2 * camera.position.distanceTo(point) * Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2) / h;
  return Math.min(SNAP_DIST, Math.max(8, 12 * mmPerPx));
}

// Kierunki strzałek na klawiaturze wg kamery: oś pokoju najbliższa ekranowemu „w prawo”
// i „w głąb” ({ axis: 'x' | 'z', sign }). null, gdy widok 3D jest schowany (Wnętrze 2D).
export function getScreenMoveDirs() {
  if (!camera || !container || container.clientWidth === 0) return null;
  const pick = (v) => (Math.abs(v.x) >= Math.abs(v.z) ? { axis: 'x', sign: Math.sign(v.x) || 1 } : { axis: 'z', sign: Math.sign(v.z) || 1 });
  const rightV = new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 0);
  let fwdV = camera.getWorldDirection(new THREE.Vector3());
  fwdV.y = 0;
  if (fwdV.lengthSq() < 0.01) fwdV = new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 1);   // widok z góry
  const right = pick(rightV);
  let forward = pick(fwdV);
  if (forward.axis === right.axis) {
    const other = right.axis === 'x' ? 'z' : 'x';
    forward = { axis: other, sign: Math.sign(fwdV[other]) || 1 };
  }
  return { right, forward };
}

// Tryb „Tylko ta szafka” (core/isolation.js): pokazywane elementy albo null. Sam widok -
// nie zapisuje się w projekcie, a w trybie nic nie da się przeciągnąć ani przesunąć strzałkami.
let isolation = null;
let isolationCamera = null; // kamera sprzed wejścia w tryb
let isolationBtn = null;

export function isIsolated() {
  return !!isolation;
}

function paintIsolationButton() {
  if (!isolationBtn) return;
  isolationBtn.innerHTML = isolation
    ? '<i class="ti ti-arrow-back-up" aria-hidden="true"></i> Wróć do całości'
    : '<i class="ti ti-focus-2" aria-hidden="true"></i> Tylko ta szafka';
  isolationBtn.classList.toggle('active', !!isolation);
}

function enterIsolation() {
  const set = isolationSet(state);
  if (!set) { showAlert('Najpierw kliknij szafkę, którą chcesz obejrzeć.'); return; }
  isolation = set;
  isolationCamera = { position: camera.position.clone(), target: controls.target.clone() };
  paintIsolationButton();
  update3D();
  setCameraView('iso');
}

export function exitIsolation() {
  if (!isolation) return;
  isolation = null;
  paintIsolationButton();
  update3D();
  if (isolationCamera) flyCamera(camera, controls, isolationCamera.position, isolationCamera.target, () => requestRender(600));
  isolationCamera = null;
}

// Obrys do kadrowania: zaznaczenie (onlySelection) albo wszystkie szafki i boki; pusty projekt = pokój.
function sceneBounds(onlySelection) {
  const sel = isolation || (onlySelection ? moveSelectionOf(state) : null);
  const boxes = [
    ...state.project.modules.filter(m => !sel || sel.moduleIds.has(m.id)).map(getModuleBox),
    ...(state.project.sidePanels || []).filter(p => !sel || sel.panelIds.has(p.id)).map(getSidePanelBox),
  ];
  if (!boxes.length) {
    if (onlySelection) return sceneBounds(false);
    const room = getRoom();
    return { x0: 0, x1: parseFloat(room.width) || DEFAULT_ROOM.width, y0: 0, y1: parseFloat(room.height) || DEFAULT_ROOM.height, z0: 0, z1: parseFloat(room.depth) || DEFAULT_ROOM.depth };
  }
  return boxes.reduce((b, s) => ({
    x0: Math.min(b.x0, s.x0), x1: Math.max(b.x1, s.x1),
    y0: Math.min(b.y0, s.y0), y1: Math.max(b.y1, s.y1),
    z0: Math.min(b.z0, s.z0), z1: Math.max(b.z1, s.z1),
  }));
}

// Widok kamery: 'front' | 'top' | 'left' | 'right' | 'iso' (cały projekt) albo 'selection'
// (zaznaczenie, bez zmiany kierunku patrzenia).
export function setCameraView(name) {
  if (!camera || !controls) return;
  const dir = name === 'selection'
    ? new THREE.Vector3().subVectors(camera.position, controls.target).toArray()
    : VIEW_DIRS[name];
  if (!dir) return;
  const { position, target } = frameBox(sceneBounds(name === 'selection'), dir, camera.fov, camera.aspect);
  flyCamera(camera, controls, position, target, () => requestRender(600));
}

function rebuildDimensions() {
  if (!dimsGroup) return;
  while (dimsGroup.children.length > 0) {
    const old = dimsGroup.children[0];
    dimsGroup.remove(old);
    disposeObject(old);
  }
  if (!showDims) return;
  // w trybie „Tylko ta szafka” wymiary liczą się z samych pokazywanych elementów
  const project = !isolation ? state.project : {
    ...state.project,
    modules: state.project.modules.filter((m) => isolation.moduleIds.has(m.id)),
    sidePanels: (state.project.sidePanels || []).filter((p) => isolation.panelIds.has(p.id)),
  };
  buildDimensionGroup(computeDimensions(project, state.activeModuleId), dimsGroup);
}

// Odczyt stanu przycisku "Ukryj/Pokaż fronty zewn." dla ui/interiorEditor.js -
// ten sam przełącznik ma teraz ukrywać fronty także we Wnętrzu 2D, nie tylko
// w podglądzie 3D (patrz toggleFrontsBtn.onclick niżej).
export function areFrontsVisible() {
  return isFrontsVisible;
}

let isDragging = false;
let dragMoved = false;   // czy w trakcie przeciągania szafka/bok faktycznie się ruszyły
let sceneDirty = false;  // update3D pominięte przy ukrytym widoku - dobudować po pokazaniu
let dragTarget = null;
let dragModule = null;
const dragOffset = new THREE.Vector3();
const dragPlane = new THREE.Plane();
const sidePanelNdcShift = new THREE.Vector2(); // przesunięcie kursora względem podstawy boku (patrz pointerdown)
const SNAP_DIST = 40;
let dragSelectionOrigins = new Map();
let dragStartOverlaps = new Set(); // szafki, na które zaznaczenie nachodziło już przed przeciąganiem
// Boki / blendy przypisane do grupy przeciąganych szafek (sidePanel.groupId) - jadą razem z nimi.
// id → { pos: pozycja w projekcie, obj: pozycja bryły w scenie } z początku przeciągania.
let dragGroupPanels = new Map();
// Przeciąganie boku/blendy: reszta jego grupy / zaznaczenia ('m:id' / 'p:id' → { kind, item, pos, obj })
// i pozycja przeciąganego boku z początku ruchu.
let dragFollowers = new Map();
let dragPanelOrigin = { x: 0, z: 0 };
let wasSelectedOnDown = false;
let panelPickedOnDown = false; // Shift + klik dobrał blendę / bok do aktywnej szafki - klik nie robi go aktywnym
// Przeciąganie boku dokładanego (core/state.js: addSidePanel) - osobny,
// prostszy tor niż moduły (bez grup, bez blend, bez trybu pionowego Alt),
// bo to pojedynczy, samodzielny obiekt. Współdzieli dragOffset/dragPlane
// z modułami (to samo drzewo pointerdown/pointermove/pointerup, nigdy oba
// naraz), ale ma własne isDragging*/dragSidePanel*, żeby nie mieszać się z
// logiką modułów w handle3DClick i module'owym pointermove.
let isDraggingSidePanel = false;
let dragSidePanelTarget = null;
let dragSidePanel = null;
// Przeciąganie z wciśniętym Alt = tylko w pionie (Y), reszta myszką = tylko
// po podłodze (X/Z) - patrz komentarz przy ustawianiu dragPlane niżej.
let verticalDrag = false;

let scene, camera, renderer, controls;
let container;
let cabinetGroup;
let roomGroup;
const WALL_THICKNESS = 20;
// Ściany bliżej kamery przygasają, żeby wnętrze prawdziwego (zamkniętego z 4 stron)
// pokoju zawsze było widoczne z orbitującej kamery — patrz updateWallVisibility().
let wallMeshes = []; // { mesh, normal: THREE.Vector3 } (normalna skierowana na zewnątrz ściany)

const raycaster = new THREE.Raycaster();
const mouse = new THREE.Vector2();
let pointerDownPos = new THREE.Vector2();

function getRoom() {
  return state.project.room || DEFAULT_ROOM;
}

// Wszystko, na czym zatrzymuje się przeciągane zaznaczenie szafek: pozostałe
// szafki oraz boki dokładane i blendy (project.sidePanels) - [{ id, box }].
function getDragObstacles() {
  const sel = state.selectedModules || new Set();
  return [
    ...state.project.modules.filter(m => !sel.has(m.id)).map(m => ({ id: m.id, box: getModuleBox(m) })),
    ...(state.project.sidePanels || []).filter(p => !dragGroupPanels.has(p.id)).map(p => ({ id: p.id, box: getSidePanelBox(p) })),
  ];
}

// Czyści i odbudowuje geometrię pokoju (podłoga + 4 ściany) na podstawie
// state.project.room. Wołane raz przy starcie i za każdym razem, gdy użytkownik
// zapisze nowe wymiary w ui/roomPanel.js (przez eksportowane niżej updateRoom()) —
// ściany nie muszą się przebudowywać przy każdej drobnej edycji szafki, więc to
// NIE jest wołane z update3D().
function rebuildRoomGeometry() {
  if (!roomGroup) return;
  while (roomGroup.children.length > 0) {
    const child = roomGroup.children[0];
    roomGroup.remove(child);
    child.geometry?.dispose();
    child.material?.dispose();
  }
  wallMeshes = [];

  const room = getRoom();
  const W = parseFloat(room.width) || DEFAULT_ROOM.width;
  const D = parseFloat(room.depth) || DEFAULT_ROOM.depth;
  const H = parseFloat(room.height) || DEFAULT_ROOM.height;

  const floorMargin = Math.max(W, D) * 0.4;
  const floorGeo = new THREE.PlaneGeometry(W + floorMargin * 2, D + floorMargin * 2);
  const floorMat = new THREE.ShadowMaterial({ opacity: 0.12 });
  const floor = new THREE.Mesh(floorGeo, floorMat);
  floor.rotation.x = -Math.PI / 2;
  floor.position.set(W / 2, 0, D / 2);
  floor.receiveShadow = true;
  roomGroup.add(floor);

  // 4 ściany prostokątnego pokoju, narożnik (0,0) = tylno-lewy — dokładnie tam, gdzie
  // dotąd stały dwie sztywno zakodowane ściany, więc istniejące projekty (moduły przy
  // x=0/z=0) nadal "stoją przy ścianie" bez żadnej migracji współrzędnych.
  // Każda ściana ma WŁASNY, przezroczysty materiał (transparent:true) — pozwala to
  // przygaszać niezależnie te bliżej kamery w updateWallVisibility(), żeby wnętrze
  // zamkniętego z 4 stron pokoju było zawsze widoczne z orbitującej kamery.
  const makeWallMat = () => new THREE.MeshStandardMaterial({
    color: 0xf7f5f1, roughness: 0.95, metalness: 0, transparent: true, opacity: 1, side: THREE.DoubleSide,
  });

  // Ściany z obrysu pokoju (core/roomShape.js) - 4 dla prostokąta, 6 dla pokoju w kształcie L.
  // Bryła leży na zewnątrz linii ściany; na narożnikach wypukłych wydłużona o grubość.
  const T = WALL_THICKNESS;
  const wallDefs = roomWalls({ ...room, width: W, depth: D }).map((w) => {
    const [dx, dz] = [(w.b[0] - w.a[0]) / w.length, (w.b[1] - w.a[1]) / w.length];
    const eA = w.extA ? T : 0, eB = w.extB ? T : 0;
    const len = w.length + eA + eB;
    const mid = (eB - eA) / 2; // przesunięcie środka wzdłuż ściany
    const cx = (w.a[0] + w.b[0]) / 2 + dx * mid + w.normal[0] * T / 2;
    const cz = (w.a[1] + w.b[1]) / 2 + dz * mid + w.normal[1] * T / 2;
    const alongX = Math.abs(dx) > 0.5;
    return {
      geo: new THREE.BoxGeometry(alongX ? len : T, H, alongX ? T : len),
      pos: [cx, H / 2, cz],
      normal: new THREE.Vector3(w.normal[0], 0, w.normal[1]),
    };
  });

  wallDefs.forEach(({ geo, pos, normal }) => {
    const mesh = new THREE.Mesh(geo, makeWallMat());
    mesh.position.set(pos[0], pos[1], pos[2]);
    mesh.receiveShadow = true;
    roomGroup.add(mesh);
    mesh.userData.isWall = true; // miarka pomija przygaszone ściany (render/measureTool.js)
    wallMeshes.push({ mesh, normal });
  });

  // Okna, drzwi i przeszkody (project.openings, core/openings.js) - cienkie bryły
  // przy wewnętrznej ścianie. Trafiają na listę wallMeshes, więc przygasają razem
  // ze swoją ścianą, gdy kamera patrzy zza niej.
  const OPENING_COLORS = { okno: 0x93c5fd, drzwi: 0xb7791f, inne: 0x9ca3af };
  getOpenings(state.project).forEach(op => {
    const b = openingBox(op, { width: W, depth: D });
    const mesh = new THREE.Mesh(
      new THREE.BoxGeometry(b.sx, b.sy, b.sz),
      new THREE.MeshStandardMaterial({ color: OPENING_COLORS[op.kind] || 0x93c5fd, roughness: 0.6, metalness: 0, transparent: true, opacity: 1 })
    );
    mesh.position.set(b.cx, b.cy, b.cz);
    roomGroup.add(mesh);
    mesh.userData.isWall = true;
    wallMeshes.push({ mesh, normal: new THREE.Vector3(b.normal[0], b.normal[1], b.normal[2]) });
  });
}

const roomCenterScratch = new THREE.Vector3();
const toCameraScratch = new THREE.Vector3();

// Wołane co klatkę z animate(): przygasza ścianę, jeśli kamera patrzy na pokój
// "zza" niej (jej normalna, skierowana na zewnątrz, wskazuje w stronę kamery) —
// dzięki temu pełny, zamknięty z 4 stron pokój nigdy nie zasłania wnętrza,
// niezależnie jak użytkownik obróci widok.
function updateWallVisibility() {
  if (!wallMeshes.length || !camera) return;
  const room = getRoom();
  roomCenterScratch.set(
    (parseFloat(room.width) || DEFAULT_ROOM.width) / 2,
    (parseFloat(room.height) || DEFAULT_ROOM.height) / 2,
    (parseFloat(room.depth) || DEFAULT_ROOM.depth) / 2
  );
  toCameraScratch.subVectors(camera.position, roomCenterScratch).normalize();

  wallMeshes.forEach(({ mesh, normal }) => {
    const facingCamera = normal.dot(toCameraScratch) > 0;
    const targetOpacity = facingCamera ? 0.05 : 0.97;
    mesh.material.opacity += (targetOpacity - mesh.material.opacity) * 0.15;
  });
}

// Ustawia cel orbitowania na środek pokoju i cofa kamerę na odległość dopasowaną
// do jego przekątnej, zachowując obecny kierunek patrzenia — żeby zmiana wymiarów
// pokoju (ui/roomPanel.js) nie "teleportowała" widoku w losowe miejsce.
function reframeCameraToRoom() {
  if (!camera || !controls) return;
  const room = getRoom();
  const W = parseFloat(room.width) || DEFAULT_ROOM.width;
  const D = parseFloat(room.depth) || DEFAULT_ROOM.depth;
  const H = parseFloat(room.height) || DEFAULT_ROOM.height;

  const center = new THREE.Vector3(W / 2, H / 3, D / 2);
  const dir = new THREE.Vector3().subVectors(camera.position, controls.target);
  if (dir.lengthSq() < 1) dir.set(0.6, 0.4, 1); // pierwsze wywołanie: kamera i target się pokrywają
  dir.normalize();

  const diag = Math.sqrt(W * W + D * D);
  const targetDist = Math.max(diag * 1.1, 1500);

  controls.target.copy(center);
  camera.position.copy(center).addScaledVector(dir, targetDist);
  controls.update();
}

// Wołane po zapisaniu nowych wymiarów w ui/roomPanel.js — przebudowuje ściany/podłogę
// i dopasowuje kamerę. Celowo NIE jest częścią update3D() (ten biegnie przy każdej
// drobnej edycji szafki; ściany pokoju zmieniają się dużo rzadziej).
export function updateRoom() {
  rebuildRoomGeometry();
  reframeCameraToRoom();
}

export function init3DViewer() {
  container = document.getElementById('viewer-3d-container') || document.getElementById('editor-3d-container') || document.querySelector('.viewer-3d');
  if (!container) return;

  scene = new THREE.Scene();
  scene.background = new THREE.Color(0xf1f5f9);

  camera = new THREE.PerspectiveCamera(45, container.clientWidth / container.clientHeight, 1, 100000);
  camera.position.set(2500, 1500, 3500); // nadpisane zaraz po utworzeniu controls przez reframeCameraToRoom()

  renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, logarithmicDepthBuffer: true }); // log. bufor głębi: bliska płaszczyzna 1 mm bez migotania krawędzi przy zbliżeniach
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2)); // ekrany 3x+ nie potrzebują 9-krotnej liczby pikseli
  renderer.setSize(container.clientWidth, container.clientHeight);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  // Bez tego PBR-owe materiały (MeshStandardMaterial) wyglądają płasko —
  // ACES daje bardziej filmowe wygaszanie świateł zamiast liniowego "wypalania".
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.0;
  renderer.outputColorSpace = THREE.SRGBColorSpace;

  container.innerHTML = '';
  container.style.position = 'relative';
  container.appendChild(renderer.domElement);
  if (import.meta.env && import.meta.env.DEV) window.__gsn = { renderer, scene, camera }; // tylko dev: podgląd statystyk renderera w konsoli

  controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.dampingFactor = 0.1; // 0.05 dawało "ślizganie" widoku po puszczeniu myszy
  // Jak w SketchUp/Blenderze: środkowy przycisk obraca (z Shift przesuwa), prawy przesuwa,
  // kółko przybliża. Lewy przycisk zostaje dla zaznaczania i przeciągania szafek.
  controls.mouseButtons = { LEFT: THREE.MOUSE.ROTATE, MIDDLE: THREE.MOUSE.ROTATE, RIGHT: THREE.MOUSE.PAN };
  // Zbliżanie do detali (łączenia, okucia): zoom w kierunku kursora, prawie do styku
  // i szybsze kółko - wcześniej kamera zatrzymywała się daleko, a bliska płaszczyzna
  // 10 mm ucinała szczegóły.
  controls.zoomToCursor = true;
  controls.zoomSpeed = 1.6;
  controls.minDistance = 20;

  // Miękkie oświetlenie otoczenia (IBL) z gotowej "pokojowej" sceny three.js —
  // bez tego płyty korpusu (MeshStandardMaterial) odbijają światło tylko z
  // dwóch kierunkowych lamp i wyglądają matowo-plastikowo. Z environment
  // dostają delikatne, realistyczne doświetlenie ze wszystkich stron.
  const pmremGenerator = new THREE.PMREMGenerator(renderer);
  scene.environment = pmremGenerator.fromScene(new RoomEnvironment(), 0.035).texture;
  pmremGenerator.dispose();

  // Intensywności świateł kierunkowych trochę niższe niż wcześniej — teraz
  // dokładają się do doświetlenia z environment, a nie muszą same za nie odpowiadać.
  const hemiLight = new THREE.HemisphereLight(0xfff7ed, 0x94a3b8, 0.45);
  scene.add(hemiLight);

  const dirLight = new THREE.DirectionalLight(0xfff4e6, 0.75);
  dirLight.position.set(4000, 5000, 6000);
  dirLight.castShadow = true;
  dirLight.shadow.mapSize.width = 2048;
  dirLight.shadow.mapSize.height = 2048;
  const d = 8000;
  dirLight.shadow.camera.left = -d; dirLight.shadow.camera.right = d;
  dirLight.shadow.camera.top = d; dirLight.shadow.camera.bottom = -d;
  dirLight.shadow.camera.far = 20000;
  dirLight.shadow.bias = -0.0005;
  scene.add(dirLight);

  const backLight = new THREE.DirectionalLight(0xe0f2fe, 0.3);
  backLight.position.set(-2000, 2000, -3000);
  scene.add(backLight);

  scene.fog = new THREE.Fog(0xf1f5f9, 9000, 24000); // wtapia ściany/podłogę w tło zamiast twardej krawędzi

  roomGroup = new THREE.Group();
  scene.add(roomGroup);
  rebuildRoomGeometry();

  cabinetGroup = new THREE.Group();
  scene.add(cabinetGroup);

  initMeasureTool({ scene, camera, renderer, container, raycaster, getTargets: () => [cabinetGroup, roomGroup] });

  // Etykiety nazw szafek - osobna grupa DOTAJĘTA WPROST DO SCENE (nie do
  // cabinetGroup), z tego samego powodu co grupa miarki (render/measureTool.js): żeby samo
  // pokazanie/ukrycie etykiet (toggleLabelsBtn niżej) mogło przełączyć tylko
  // .visible bez pełnego update3D(). Zawartość i tak jest przebudowywana przy
  // każdym update3D() razem z cabinetGroup (patrz tam), bo pozycje/nazwy mogły
  // się zmienić.
  labelsGroup = new THREE.Group();
  labelsGroup.visible = showLabels;
  scene.add(labelsGroup);

  // Wymiary - tak samo osobna grupa wprost w scenie (przełączanie bez przebudowy szafek).
  dimsGroup = new THREE.Group();
  scene.add(dimsGroup);
  guidesGroup = new THREE.Group();
  scene.add(guidesGroup);

  reframeCameraToRoom();

  renderer.domElement.addEventListener('pointerdown', (e) => {
      pointerDownPos.set(e.clientX, e.clientY);
      // „Tylko ta szafka”: bez przeciągania - lewy przycisk obraca widok (klik w handle3DClick).
      if (alignMode.active || isMeasureActive() || isolation) return;

      const rect = renderer.domElement.getBoundingClientRect();
      mouse.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      mouse.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(mouse, camera);

      const intersects = raycaster.intersectObjects(cabinetGroup.children, true);
      if (intersects.length > 0) {
          let group = intersects[0].object;
          while(group.parent && group.parent !== cabinetGroup) { group = group.parent; }
          
          if (group.userData && group.userData.moduleId) {
              isDragging = true;
              dragTarget = group;
              dragModule = state.project.modules.find(m => m.id === group.userData.moduleId);
              
              controls.enabled = false;

              // Płaszczyzna przeciągania musi być POZIOMA (normalna = pion Y),
              // nie skierowana na kamerę - inaczej przy pochylonej (orbitującej)
              // kamerze przesunięcie myszką "w bok" na ekranie mapowało się na
              // ruch po płaszczyźnie ekranu w 3D, czyli w rzeczywistości po
              // przekątnej (z domieszką Y/Z), więc szafka "uciekała" w górę albo
              // w głąb zamiast jechać wzdłuż podłogi - zgłoszony bug. Płaszczyzna
              // pozioma sprawia, że mysz zawsze rusza modułem wyłącznie po X/Z
              // (po podłodze), niezależnie od kąta kamery.
              //
              // Trzymając Alt: odwrotnie - płaszczyzna PIONOWA (billboard,
              // zawiera oś Y, zwrócona w stronę rzutu kamery na podłogę), więc
              // mysz rusza modułem wyłącznie w GÓRĘ/DÓŁ (Y), z zablokowanym X/Z -
              // bez tego, po wprowadzeniu wyłącznie poziomego przeciągania,
              // nie dało się już wcale podnieść/opuścić modułu myszką
              // (zgłoszony bug), tylko przez wpisanie liczby w polu bocznym.
              verticalDrag = e.altKey;
              let normal;
              if (verticalDrag) {
                  const camDir = camera.getWorldDirection(new THREE.Vector3());
                  camDir.y = 0;
                  if (camDir.lengthSq() < 1e-6) camDir.set(0, 0, 1);
                  camDir.normalize();
                  normal = camDir;
              } else {
                  normal = new THREE.Vector3(0, 1, 0);
              }
              dragPlane.setFromNormalAndCoplanarPoint(normal, intersects[0].point);
              dragOffset.copy(dragTarget.position).sub(intersects[0].point);
              
              if (!state.selectedModules) state.selectedModules = new Set();
              wasSelectedOnDown = state.selectedModules.has(dragModule.id);

              if (!wasSelectedOnDown) {
                  // cała grupa (szafki + jej blendy/boki); Shift/Ctrl dokłada do zaznaczenia
                  const sel = clickSelection(state.project, { moduleIds: state.selectedModules, panelIds: state.selectedSidePanels, picks: state.editPicks, activeId: state.activeModuleId, activePanelId: state.activeSidePanelId },
                      'module', dragModule.id, e.shiftKey || e.ctrlKey || e.metaKey);
                  state.selectedModules = sel.moduleIds;
                  state.selectedSidePanels = sel.panelIds;
                  state.editPicks = sel.picks;
                  state.activeModuleId = dragModule.id;
                  state.activeSidePanelId = null;
                  updateSidebar();
                  initPropertiesPanel();
                  update3D();
              }

              dragSelectionOrigins.clear();
              state.selectedModules.forEach(id => {
                  const m = state.project.modules.find(mod => mod.id === id);
                  if (m) dragSelectionOrigins.set(id, { x: m.position.x || 0, y: m.position.y || 0, z: m.position.z || 0 });
              });
              dragGroupPanels = new Map();
              const dragGroupIds = new Set(state.project.modules.filter(m => state.selectedModules.has(m.id) && m.groupId).map(m => m.groupId));
              const selPanels = state.selectedSidePanels || new Set();
              (state.project.sidePanels || []).forEach(p => {
                  if (!selPanels.has(p.id) && !(p.groupId && dragGroupIds.has(p.groupId))) return;
                  const obj = cabinetGroup.children.find(g => g.userData && g.userData.sidePanelId === p.id);
                  dragGroupPanels.set(p.id, {
                      pos: { x: parseFloat(p.position.x) || 0, y: parseFloat(p.position.y) || 0, z: parseFloat(p.position.z) || 0 },
                      obj: obj ? obj.position.clone() : null,
                  });
              });
              dragStartOverlaps = new Set();
              const selBoxes = state.project.modules.filter(m => state.selectedModules.has(m.id)).map(getModuleBox);
              getDragObstacles().forEach(o => {
                  if (selBoxes.some(sb => boxesOverlap(sb, o.box))) dragStartOverlaps.add(o.id);
              });

              dragTarget = cabinetGroup.children.find(g => g.userData.moduleId === dragModule.id);
          } else if (group.userData && group.userData.sidePanelId) {
              dragSidePanel = state.project.sidePanels.find(p => p.id === group.userData.sidePanelId);
              if (dragSidePanel) {
                  isDraggingSidePanel = true;
                  controls.enabled = false;

                  // Płaszczyzna przeciągania boku leży na jego PODSTAWIE (poziom y boku), nie na
                  // wysokości klikniętego punktu: bok ma 2,6 m, więc złapany wysoko dawał
                  // płaszczyznę prawie równoległą do kierunku patrzenia i kilkumilimetrowy
                  // ruch myszy przesuwał go o metry.
                  const normal = new THREE.Vector3(0, 1, 0);
                  dragPlane.setFromNormalAndCoplanarPoint(normal, new THREE.Vector3(0, parseFloat(dragSidePanel.position.y) || 0, 0));

                  const wasActive = state.activeSidePanelId === dragSidePanel.id;
                  panelPickedOnDown = false;
                  if (!wasActive) {
                      // jak w lewym panelu: klik = grupa boku, Shift/Ctrl dokłada go do zaznaczenia szafek
                      const sel = clickSelection(state.project, { moduleIds: state.selectedModules || new Set(), panelIds: state.selectedSidePanels, picks: state.editPicks, activeId: state.activeModuleId, activePanelId: state.activeSidePanelId },
                          'panel', dragSidePanel.id, e.shiftKey || e.ctrlKey || e.metaKey);
                      state.selectedModules = sel.moduleIds;
                      state.selectedSidePanels = sel.panelIds;
                      state.editPicks = sel.picks;
                      panelPickedOnDown = !!sel.picked;
                      if (!sel.picked) {
                          state.activeSidePanelId = dragSidePanel.id;
                          state.activeModuleId = null;
                      }
                      updateSidebar();
                      initPropertiesPanel();
                      update3D();
                      dragSidePanelTarget = cabinetGroup.children.find(g => g.userData && g.userData.sidePanelId === dragSidePanel.id);
                  } else {
                      dragSidePanelTarget = group;
                  }

                  // Ruch myszy liczymy względem EKRANOWEJ pozycji podstawy boku: zapamiętujemy,
                  // o ile kursor (złapany np. wysoko na boku) jest przesunięty względem
                  // podstawy, i przy przeciąganiu tnie promień przez podstawę leżącą na podłodze.
                  // Dzięki temu podstawa boku jedzie 1:1 za kursorem, a płaszczyzna nie jest
                  // prawie równoległa do promienia (bok złapany za górę skakał o metry).
                  // Grupa / zaznaczenie (Shift/Ctrl) jedzie razem z przeciąganym bokiem.
                  dragPanelOrigin = { x: parseFloat(dragSidePanel.position.x) || 0, z: parseFloat(dragSidePanel.position.z) || 0 };
                  dragFollowers = new Map();
                  const addFollower = (kind, item) => {
                      const obj = cabinetGroup.children.find(g => g.userData && (kind === 'm' ? g.userData.moduleId === item.id : g.userData.sidePanelId === item.id));
                      dragFollowers.set(kind + ':' + item.id, {
                          kind, item, obj: obj ? obj.position.clone() : null,
                          pos: { x: parseFloat(item.position.x) || 0, z: parseFloat(item.position.z) || 0 },
                      });
                  };
                  state.project.modules.forEach(m => { if (state.selectedModules && state.selectedModules.has(m.id)) addFollower('m', m); });
                  state.project.sidePanels.forEach(p => { if (p.id !== dragSidePanel.id && state.selectedSidePanels && state.selectedSidePanels.has(p.id)) addFollower('p', p); });

                  const basePoint = new THREE.Vector3(dragSidePanelTarget.position.x, parseFloat(dragSidePanel.position.y) || 0, dragSidePanelTarget.position.z);
                  const baseNdc = basePoint.clone().project(camera);
                  sidePanelNdcShift.set(baseNdc.x - mouse.x, baseNdc.y - mouse.y);
                  dragOffset.set(0, 0, 0);
              }
          }
      }
  });

  window.addEventListener('pointermove', (e) => {
      if (isDraggingSidePanel && dragSidePanelTarget && dragSidePanel) {
          const rect = renderer.domElement.getBoundingClientRect();
          mouse.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
          mouse.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
          raycaster.setFromCamera(mouse, camera);

          mouse.add(sidePanelNdcShift);
          raycaster.setFromCamera(mouse, camera);

          const intersect = new THREE.Vector3();
          if (!raycaster.ray.intersectPlane(dragPlane, intersect)) return;
          dragMoved = true;
          requestRender();

          const newGroupPos = intersect.clone().add(dragOffset);
          const { worldW, worldD } = getWorldFootprint(dragSidePanel);

          // Przyciąganie do szafek (z blendami), innych boków i ścian oraz wypchnięcie
          // z korpusu - patrz core/sidePanelSnap.js. Elementy jadące razem z nim (grupa) nie
          // są celem przyciągania.
          const snapProject = dragFollowers.size
              ? { ...state.project,
                  modules: state.project.modules.filter(m => !dragFollowers.has('m:' + m.id)),
                  sidePanels: state.project.sidePanels.filter(p => !dragFollowers.has('p:' + p.id)) }
              : state.project;
          const snapped = snapSidePanel(dragSidePanel, newGroupPos.x - worldW / 2, newGroupPos.z - worldD / 2, snapProject, dragSnapDist(e, dragSidePanelTarget.position));
          const snapX = snapped.x;
          const snapZ = snapped.z;

          dragSidePanel.position.x = Math.round(snapX * 100) / 100;
          dragSidePanel.position.z = Math.round(snapZ * 100) / 100;

          const H = parseFloat(dragSidePanel.dimensions.height) || 0;
          const y = parseFloat(dragSidePanel.position.y) || 0;
          dragSidePanelTarget.position.set(snapX + worldW / 2, y + H / 2, snapZ + worldD / 2);

          // reszta grupy / zaznaczenia - o to samo przesunięcie
          const dx = dragSidePanel.position.x - dragPanelOrigin.x;
          const dz = dragSidePanel.position.z - dragPanelOrigin.z;
          dragFollowers.forEach((f) => {
              f.item.position.x = Math.round((f.pos.x + dx) * 100) / 100;
              f.item.position.z = Math.round((f.pos.z + dz) * 100) / 100;
              const obj = f.obj && cabinetGroup.children.find(g => g.userData && (f.kind === 'm' ? g.userData.moduleId === f.item.id : g.userData.sidePanelId === f.item.id));
              if (obj) obj.position.set(f.obj.x + dx, f.obj.y, f.obj.z + dz);
          });
          {
              const movingBoxes = [getSidePanelBox(dragSidePanel)];
              dragFollowers.forEach((f) => movingBoxes.push(f.kind === 'm' ? getModuleBox(f.item) : getSidePanelBox(f.item)));
              const restBoxes = [
                  ...snapProject.modules.map(getModuleBox),
                  ...snapProject.sidePanels.filter(p => p.id !== dragSidePanel.id).map(getSidePanelBox),
              ];
              showSnapGuides([], movingBoxes, restBoxes);
          }
          return;
      }

      if (!isDragging || !dragTarget || !dragModule) return;
      
      const rect = renderer.domElement.getBoundingClientRect();
      mouse.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      mouse.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(mouse, camera);
      
      // Kursor nad horyzontem (promień nie trafia w płaszczyznę podłogi): bez tego
      // intersect zostawał (0,0,0) i szafka skakała do rogu pokoju.
      const intersect = new THREE.Vector3();
      if (!raycaster.ray.intersectPlane(dragPlane, intersect)) return;
      dragMoved = true;
      requestRender();

      {
          let newGroupPos = intersect.add(dragOffset);

          const H = parseFloat(dragModule.dimensions.height) || 720;
          // Odcisk na podłodze (worldW/worldD) - przy rotation 90/270 zamienia się
          // szerokość z głębokością (patrz core/layout.js getWorldFootprint). To on,
          // nie surowe dimensions.width/depth, decyduje gdzie leży róg (position.x/z)
          // - modGroup w update3D() centruje się dokładnie tak samo.
          const { worldW, worldD } = getWorldFootprint(dragModule);
          let baseOffsetY = (dragModule.legs && dragModule.legs.active) ? (parseFloat(dragModule.legs.height) || 100) : 0;

          const orig = dragSelectionOrigins.get(dragModule.id);

          // Tryb pionowy (Alt): X/Z zostają PRZYPIĘTE do pozycji sprzed
          // przeciągania - liczy się tylko intersect.y z pionowej płaszczyzny
          // (patrz pointerdown wyżej). Bez tego nawet drobny poziomy ruch myszką
          // w trakcie podnoszenia/opuszczania modułu przesuwałby go też w bok.
          let snapX = (verticalDrag && orig) ? orig.x : newGroupPos.x - worldW/2;
          let snapY = newGroupPos.y - H/2 - baseOffsetY;
          let snapZ = (verticalDrag && orig) ? orig.z : newGroupPos.z - worldD/2;

          // Shift w trakcie przeciągania = ruch tylko wzdłuż jednej osi (tej, w
          // którą mysz odjechała dalej) - przesuwanie szafki wzdłuż rzędu bez
          // wypadania przed/za linię.
          let lockX = verticalDrag, lockZ = verticalDrag;
          if (!verticalDrag && e.shiftKey && orig) {
              if (Math.abs(snapX - orig.x) >= Math.abs(snapZ - orig.z)) { snapZ = orig.z; lockZ = true; }
              else { snapX = orig.x; lockX = true; }
          }

          const room = getRoom();

          // Przyciąganie do ścian i krawędzi sąsiadów (najbliższy kandydat,
          // w tym fronty równo) - core/moduleDrag.js.
          const others = state.project.modules
              .filter(o => !(state.selectedModules && state.selectedModules.has(o.id)))
              .map(o => {
                  const { worldW: oW, worldD: oD } = getWorldFootprint(o);
                  return {
                      x: parseFloat(o.position.x) || 0, y: parseFloat(o.position.y) || 0, z: parseFloat(o.position.z) || 0,
                      w: oW, d: oD, h: parseFloat(o.dimensions.height) || 720,
                      // lico frontów (szafka narożna ma dwa ramiona - bez lica)
                      rot: o.type === 'corner_cabinet' ? undefined : getWorldFootprint(o).rotation,
                      front: frontAllowance(state.project, o),
                  };
              });
          // Boki dokładane i blendy też przyciągają (tylko X/Z).
          (state.project.sidePanels || []).forEach(p => {
              const b = getSidePanelBox(p);
              others.push({ x: b.x0, y: b.y0, z: b.z0, w: b.x1 - b.x0, d: b.z1 - b.z0, h: b.y1 - b.y0, noY: true });
          });
          // Reszta zaznaczenia (grupa) też przyciąga swoimi krawędziami.
          const selection = [];
          if (orig) {
              state.selectedModules.forEach(id => {
                  const m = id !== dragModule.id && state.project.modules.find(mod => mod.id === id);
                  const mOrig = dragSelectionOrigins.get(id);
                  if (!m || !mOrig) return;
                  const { worldW: mW, worldD: mD } = getWorldFootprint(m);
                  selection.push({ dx: mOrig.x - orig.x, dy: mOrig.y - orig.y, dz: mOrig.z - orig.z, w: mW, d: mD, h: parseFloat(m.dimensions.height) || 720 });
              });
              dragGroupPanels.forEach((o, id) => {
                  const p = state.project.sidePanels.find(sp => sp.id === id);
                  if (!p) return;
                  const { worldW: pW, worldD: pD } = getWorldFootprint(p);
                  selection.push({ dx: o.pos.x - orig.x, dy: 0, dz: o.pos.z - orig.z, w: pW, d: pD, h: parseFloat(p.dimensions.height) || 0 });
              });
          }
          const isCorner = dragModule.type === 'corner_cabinet';
          const snapped = snapModulePosition({ x: snapX, y: snapY, z: snapZ }, { w: worldW, d: worldD, h: H }, others, room, dragSnapDist(e, dragTarget.position), {
              lockX, lockZ, selection,
              rotation: isCorner ? null : getWorldFootprint(dragModule).rotation,
              front: frontAllowance(state.project, dragModule),
              wallGap: isCorner ? 0 : getWallGap(state.project, dragModule.type),
          });
          snapX = snapped.x;
          snapY = snapped.y;
          snapZ = snapped.z;

          if (!verticalDrag) {
              snapX = Math.max(0, snapX);
              snapX = Math.min(room.width - worldW, snapX);
              snapZ = Math.max(0, snapZ);
          }
          snapY = Math.max(0, snapY);

          if (orig) {
              let deltaX = snapX - orig.x;
              let deltaY = snapY - orig.y;
              let deltaZ = snapZ - orig.z;

              // Twardy limit do wnętrza pokoju - liczony na WSPÓLNEJ delcie całego
              // zaznaczenia (np. grupy), nie osobno dla każdego modułu. Osobne
              // przycinanie każdego modułu do własnych granic rozjeżdżało grupę
              // (jeden człon zatrzymywał się przy ścianie wcześniej niż reszta,
              // więc grupa traciła sztywny, wzajemny odstęp) - stąd zgłoszony bug
              // z modułami "przenikającymi" się i ścianami przy grupach.
              state.selectedModules.forEach(id => {
                  const m = state.project.modules.find(mod => mod.id === id);
                  const mOrig = dragSelectionOrigins.get(id);
                  if (!m || !mOrig) return;
                  const { worldW: mW, worldD: mD } = getWorldFootprint(m);
                  const minDeltaX = -mOrig.x;
                  const maxDeltaX = Math.max(0, room.width - mW) - mOrig.x;
                  const maxDeltaZ = Math.max(0, room.depth - mD) - mOrig.z;
                  deltaX = Math.min(Math.max(deltaX, minDeltaX), maxDeltaX);
                  deltaZ = Math.min(Math.max(deltaZ, -mOrig.z), maxDeltaZ);
              });

              // Kolizje: przeciągane zaznaczenie jedzie od ostatniej pozycji
              // i zatrzymuje się na sąsiadach, a sąsiedzi stoją w miejscu
              // (core/moduleDrag.js) - wcześniej byli odpychani łańcuchowo i
              // przypadkowe szturchnięcie środkowej szafki rozjeżdżało cały rząd.
              // Przeszkodami są też boki dokładane i blendy (getDragObstacles).
              // Pomijamy szafki, na które zaznaczenie nachodziło już przed
              // przeciąganiem, żeby stare nałożenie nie blokowało ruchu.
              const prev = {
                  x: (parseFloat(dragModule.position.x) || 0) - orig.x,
                  y: (parseFloat(dragModule.position.y) || 0) - orig.y,
                  z: (parseFloat(dragModule.position.z) || 0) - orig.z,
              };
              const selectedBoxes = [
                  ...state.project.modules.filter(m => state.selectedModules.has(m.id)).map(getModuleBox),
                  ...(state.project.sidePanels || []).filter(p => dragGroupPanels.has(p.id)).map(getSidePanelBox),
              ];
              const otherBoxes = getDragObstacles()
                  .filter(o => !dragStartOverlaps.has(o.id))
                  .map(o => o.box);
              const swept = sweepSelection(selectedBoxes, { dx: deltaX - prev.x, dy: deltaY - prev.y, dz: deltaZ - prev.z }, otherBoxes);
              deltaX = prev.x + swept.dx;
              deltaY = prev.y + swept.dy;
              deltaZ = prev.z + swept.dz;

              state.selectedModules.forEach(id => {
                  const m = state.project.modules.find(mod => mod.id === id);
                  if (!m) return;
                  const mOrig = dragSelectionOrigins.get(id);
                  if (mOrig) {
                      m.position.x = Math.round((mOrig.x + deltaX) * 100) / 100;
                      m.position.y = Math.round((mOrig.y + deltaY) * 100) / 100;
                      m.position.z = Math.round((mOrig.z + deltaZ) * 100) / 100;

                      const tTarget = cabinetGroup.children.find(g => g.userData.moduleId === id);
                      if (tTarget) {
                          const tH = parseFloat(m.dimensions.height) || 720;
                          const { worldW: tW, worldD: tD } = getWorldFootprint(m);
                          const tBaseY = (m.legs && m.legs.active) ? (parseFloat(m.legs.height) || 100) : 0;
                          tTarget.position.set(
                              m.position.x + tW/2,
                              m.position.y + tBaseY + tH/2,
                              m.position.z + tD/2
                          );
                      }
                  }
              });
              dragGroupPanels.forEach((o, id) => {
                  const p = state.project.sidePanels.find(sp => sp.id === id);
                  if (!p) return;
                  p.position.x = Math.round((o.pos.x + deltaX) * 100) / 100;
                  p.position.y = Math.round((o.pos.y + deltaY) * 100) / 100;
                  p.position.z = Math.round((o.pos.z + deltaZ) * 100) / 100;
                  const obj = o.obj && cabinetGroup.children.find(g => g.userData && g.userData.sidePanelId === id);
                  if (obj) obj.position.set(o.obj.x + deltaX, o.obj.y + deltaY, o.obj.z + deltaZ);
              });
          }

          // Linie pomocnicze: tylko to, co faktycznie trzyma szafkę (kolizja / ściana mogły
          // zatrzymać ją przed złapaną krawędzią) + odstępy do sąsiadów.
          {
              const px = parseFloat(dragModule.position.x) || 0, py = parseFloat(dragModule.position.y) || 0, pz = parseFloat(dragModule.position.z) || 0;
              const held = (snapped.guides || []).filter(g => Math.abs((g.axis === 'x' ? px - snapped.x : g.axis === 'y' ? py - snapped.y : pz - snapped.z)) < 0.05);
              const movingBoxes = [
                  ...state.project.modules.filter(m => state.selectedModules.has(m.id)).map(getModuleBox),
                  ...(state.project.sidePanels || []).filter(p => dragGroupPanels.has(p.id)).map(getSidePanelBox),
              ];
              showSnapGuides(held, movingBoxes, getDragObstacles().map(o => o.box));
          }

          const inpX = document.getElementById('input-pos-x');
          const inpY = document.getElementById('input-pos-y');
          const inpZ = document.getElementById('input-pos-z');
          if (inpX) inpX.value = dragModule.position.x;
          if (inpY) inpY.value = dragModule.position.y;
          if (inpZ) inpZ.value = dragModule.position.z;
      }
  });

  // Zwykłe kliknięcie (bez ruchu) nie przebudowuje sceny drugi raz - zaznaczenie
  // odświeżył już pointerdown. pointercancel (pióro, dotyk, utrata wskaźnika) kończy
  // przeciąganie tak samo, inaczej kamera zostawała zablokowana (controls.enabled = false).
  const endPointerDrag = () => {
      const moved = dragMoved;
      dragMoved = false;
      clearSnapGuides();
      requestRender();
      dragGroupPanels = new Map();
      dragFollowers = new Map();
      if (isDragging && !moved) {
          isDragging = false;
          dragTarget = null;
          dragModule = null;
          controls.enabled = true;
      }
      if (isDraggingSidePanel && !moved) {
          isDraggingSidePanel = false;
          dragSidePanelTarget = null;
          dragSidePanel = null;
          controls.enabled = true;
      }
      if (isDragging) {
          isDragging = false;
          // Ostateczne, świadome obrotu zabezpieczenie (patrz clampModuleToRoom w
          // core/layout.js) - snapowanie/twardy limit w pointermove wyżej zna
          // blendy tylko dla rotation===0, więc dla obróconego modułu mógł
          // wypuścić blendę poza pokój w trakcie przeciągania.
          if (state.selectedModules) {
              state.selectedModules.forEach(id => {
                  const m = state.project.modules.find(mod => mod.id === id);
                  if (m) clampModuleToRoom(m);
              });
              update3D();
          }
          dragTarget = null;
          dragModule = null;
          controls.enabled = true;
          updateSidebar();
          initPropertiesPanel();
      }
      if (isDraggingSidePanel) {
          isDraggingSidePanel = false;
          dragSidePanelTarget = null;
          dragSidePanel = null;
          controls.enabled = true;
          update3D();
          updateSidebar();
          initPropertiesPanel(); // odśwież wartości X/Z w formularzu po snapowaniu
      }
  };
  window.addEventListener('pointerup', endPointerDrag);
  // Esc w trakcie przeciągania = wróć do pozycji sprzed ruchu.
  window.addEventListener('keydown', (e) => {
      if (e.key !== 'Escape' || !(isDragging || isDraggingSidePanel)) return;
      if (isDragging) {
          dragSelectionOrigins.forEach((o, id) => {
              const m = state.project.modules.find(mod => mod.id === id);
              if (m) { m.position.x = o.x; m.position.y = o.y; m.position.z = o.z; }
          });
          dragGroupPanels.forEach((o, id) => {
              const p = state.project.sidePanels.find(sp => sp.id === id);
              if (p) { p.position.x = o.pos.x; p.position.y = o.pos.y; p.position.z = o.pos.z; }
          });
      } else {
          dragSidePanel.position.x = dragPanelOrigin.x;
          dragSidePanel.position.z = dragPanelOrigin.z;
          dragFollowers.forEach((f) => { f.item.position.x = f.pos.x; f.item.position.z = f.pos.z; });
      }
      dragMoved = true;   // wymusza przebudowę sceny w endPointerDrag
      e.preventDefault();
      endPointerDrag();
  });
  window.addEventListener('pointercancel', endPointerDrag);

  renderer.domElement.addEventListener('pointerup', (e) => {
      if (Math.abs(e.clientX - pointerDownPos.x) < 5 && Math.abs(e.clientY - pointerDownPos.y) < 5) {
          handle3DClick(e);
      }
  });

  // Tylko aktualizuje współrzędne kursora (tanie) - faktyczny raycast/snap
  // (updateMeasureHover) liczy się raz na klatkę w animate(), nie na każdy
  // mousemove (który potrafi odpalać się kilkaset razy/s).
  renderer.domElement.addEventListener('mousemove', (e) => {
      if (!isMeasureActive()) return;
      const r = renderer.domElement.getBoundingClientRect();
      measureHoverMouse.x = ((e.clientX - r.left) / r.width) * 2 - 1;
      measureHoverMouse.y = -((e.clientY - r.top) / r.height) * 2 + 1;
      measureDirty = true;
  });

  const uiOverlay = document.createElement('div');
  uiOverlay.className = 'view-toolbar'; // styl: global.css
  
  const toggleBtn = document.createElement('button');
  toggleBtn.innerHTML = '<i class="ti ti-refresh" aria-hidden="true"></i> Przezroczysty (Szkic)';
  toggleBtn.className = 'btn view-btn active';
  
  toggleBtn.onclick = () => {
      setXrayMode(!isXrayMode);
      toggleBtn.innerHTML = isXrayMode ? '<i class="ti ti-refresh" aria-hidden="true"></i> Przezroczysty (Szkic)' : '<i class="ti ti-refresh" aria-hidden="true"></i> Realistyczny (Bryły)';
      toggleBtn.classList.toggle('active', isXrayMode);
      update3D();
  };
  
  const colorModeHtml = () => `<i class="ti ti-palette" aria-hidden="true"></i> Kolory: ${colorMode === 'materials' ? 'materiały' : 'rzeczywiste'}`;
  const colorModeBtn = document.createElement('button');
  colorModeBtn.className = 'btn view-btn' + (colorMode === 'materials' ? ' active' : '');
  colorModeBtn.title = 'Rzeczywiste - kolor dekoru / lakieru; materiały - każdy materiał projektu w innym, wyraźnym kolorze (legenda w rogu)';
  colorModeBtn.innerHTML = colorModeHtml();
  colorModeBtn.onclick = () => {
      setColorMode(colorMode === 'materials' ? 'real' : 'materials');
      colorModeBtn.innerHTML = colorModeHtml();
      colorModeBtn.classList.toggle('active', colorMode === 'materials');
      update3D();
  };

  const toggleFrontsBtn = document.createElement('button');
  toggleFrontsBtn.innerHTML = '<i class="ti ti-door" aria-hidden="true"></i> Ukryj fronty zewn.';
  toggleFrontsBtn.className = 'btn view-btn';
  
  toggleFrontsBtn.onclick = () => {
      isFrontsVisible = !isFrontsVisible;
      toggleFrontsBtn.innerHTML = isFrontsVisible ? '<i class="ti ti-door" aria-hidden="true"></i> Ukryj fronty zewn.' : '<i class="ti ti-door" aria-hidden="true"></i> Pokaż fronty zewn.';
      toggleFrontsBtn.classList.toggle('active', !isFrontsVisible);
      update3D();
      renderInteriorEditorIfVisible();
  };

  // Boki dokładane, blendy i blaty - każda grupa z własnym przyciskiem (wcześniej chował
  // je "Ukryj fronty zewn.", choć to nie fronty).
  const makeVisibilityToggle = (icon, name, title, get, set) => {
      const btn = document.createElement('button');
      btn.className = 'btn view-btn';
      btn.title = title;
      const paint = () => {
          btn.innerHTML = `<i class="ti ti-${icon}" aria-hidden="true"></i> ${get() ? 'Ukryj' : 'Pokaż'} ${name}`;
          btn.classList.toggle('active', !get());
      };
      btn.onclick = () => { set(!get()); paint(); update3D(); };
      paint();
      return btn;
  };
  const toggleSidePanelsBtn = makeVisibilityToggle('layout-board', 'boki', 'Boki dokładane',
      () => isSidePanelsVisible, (v) => { isSidePanelsVisible = v; });
  const toggleBlendsBtn = makeVisibilityToggle('layout-distribute-vertical', 'blendy', 'Blendy',
      () => isBlendsVisible, (v) => { isBlendsVisible = v; });
  const toggleWorktopsBtn = makeVisibilityToggle('square', 'blaty', 'Blaty',
      () => isWorktopsVisible, (v) => { isWorktopsVisible = v; });

  const toggleInteriorBtn = document.createElement('button');
  toggleInteriorBtn.innerHTML = '<i class="ti ti-layout-list" aria-hidden="true"></i> Wnętrze 2D';
  toggleInteriorBtn.title = 'Klikalny edytor wnęk — dziel/obsadzaj fronty bez trafiania w 3D';
  toggleInteriorBtn.className = 'btn view-btn';
  toggleInteriorBtn.onclick = () => toggleInteriorEditor();
  // Napis przycisku zgodny z widokiem także przy przełączeniu z innego miejsca (tryb
  // wyrównywania, przycisk wnętrza skosu) - toggleInteriorEditor wysyła zdarzenie.
  // Rozmiar renderera po powrocie do 3D pilnuje ResizeObserver niżej.
  window.addEventListener('interiorEditorToggle', (e) => {
      const showingInterior = !!(e.detail && e.detail.visible);
      toggleInteriorBtn.innerHTML = showingInterior ? '<i class="ti ti-cube" aria-hidden="true"></i> Podgląd 3D' : '<i class="ti ti-layout-list" aria-hidden="true"></i> Wnętrze 2D';
      toggleInteriorBtn.classList.toggle('active', showingInterior);
  });

  const toggleMeasureBtn = document.createElement('button');
  toggleMeasureBtn.innerHTML = '<i class="ti ti-ruler-measure" aria-hidden="true"></i> Miarka';
  toggleMeasureBtn.title = 'Kliknij dwa punkty na scenie, żeby zmierzyć odległość między nimi';
  toggleMeasureBtn.className = 'btn view-btn';
  toggleMeasureBtn.onclick = () => toggleMeasureMode();
  setMeasureButton(toggleMeasureBtn);

  isolationBtn = document.createElement('button');
  isolationBtn.type = 'button';
  isolationBtn.className = 'btn view-btn';
  isolationBtn.title = 'Pokazuje samą zaznaczoną szafkę (kilka po Shift/Ctrl) bez ryzyka przesunięcia; Esc wraca';
  isolationBtn.onclick = () => (isolation ? exitIsolation() : enterIsolation());
  paintIsolationButton();
  window.addEventListener('keydown', (e) => {
      if (e.key !== 'Escape' || !isolation || e.defaultPrevented) return;
      const tag = document.activeElement?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || document.querySelector('.modal-overlay, .hub-overlay')) return;
      exitIsolation();
  });

  const toggleDimsBtn = document.createElement('button');
  toggleDimsBtn.innerHTML = '<i class="ti ti-ruler-2" aria-hidden="true"></i> Wymiary';
  toggleDimsBtn.title = 'Łańcuchy wymiarów wzdłuż ścian i wymiary zaznaczonej szafki';
  toggleDimsBtn.className = 'btn view-btn' + (showDims ? ' active' : '');
  toggleDimsBtn.onclick = () => {
      showDims = !showDims;
      try { localStorage.setItem('viewerShowDims', showDims ? '1' : '0'); } catch (e) {}
      toggleDimsBtn.classList.toggle('active', showDims);
      rebuildDimensions();
      requestRender();
  };

  const labelsBtnHtml = (on) => `<i class="ti ti-tag" aria-hidden="true"></i> ${on ? 'Ukryj nazwy' : 'Pokaż nazwy'}`;
  const toggleLabelsBtn = document.createElement('button');
  toggleLabelsBtn.innerHTML = labelsBtnHtml(showLabels);
  toggleLabelsBtn.title = 'Etykiety z nazwami szafek nad każdą z nich';
  toggleLabelsBtn.className = 'btn view-btn' + (showLabels ? ' active' : '');
  toggleLabelsBtn.onclick = () => {
      showLabels = !showLabels;
      try { localStorage.setItem('viewerShowLabels', showLabels ? '1' : '0'); } catch (e) {}
      toggleLabelsBtn.innerHTML = labelsBtnHtml(showLabels);
      toggleLabelsBtn.classList.toggle('active', showLabels);
      if (labelsGroup) labelsGroup.visible = showLabels && !isolation;
      requestRender();
  };

  // Szybkie widoki kamery (render/cameraViews.js).
  const viewsBox = document.createElement('div');
  viewsBox.className = 'seg';
  [['front', 'Przód', 'Widok od frontu (na tylną ścianę)'], ['top', 'Góra', 'Widok z góry'],
   ['left', 'Lewa', 'Widok od lewej ściany'], ['right', 'Prawa', 'Widok od prawej ściany'],
   ['iso', '3D', 'Widok ukośny na cały projekt'], ['selection', 'Zaznaczone', 'Przybliż do zaznaczonych szafek']].forEach(([name, text, title]) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'seg-btn';
      b.title = title;
      b.textContent = text;
      b.onclick = () => setCameraView(name);
      viewsBox.appendChild(b);
  });
  uiOverlay.appendChild(viewsBox);
  uiOverlay.appendChild(isolationBtn);
  uiOverlay.appendChild(toggleBtn);
  uiOverlay.appendChild(colorModeBtn);
  uiOverlay.appendChild(toggleFrontsBtn);
  uiOverlay.appendChild(toggleSidePanelsBtn);
  uiOverlay.appendChild(toggleBlendsBtn);
  uiOverlay.appendChild(toggleWorktopsBtn);
  uiOverlay.appendChild(toggleLabelsBtn);
  uiOverlay.appendChild(toggleInteriorBtn);
  uiOverlay.appendChild(toggleMeasureBtn);
  uiOverlay.appendChild(toggleDimsBtn);
  // NAPRAWA: overlay wpięty w .center-panel (nie w #editor-3d-container), bo
  // przełącznik "Wnętrze 2D" chowa cały #editor-3d-container display:none —
  // gdyby overlay był jego dzieckiem, przycisk powrotu do 3D zniknąłby razem z nim.
  (container.parentElement || container).appendChild(uiOverlay);

  // Ruch myszy nad panelami bocznymi czy hubem nie ma powodu odświeżać sceny - tylko
  // zdarzenia na płótnie (przeciąganie szafek woła requestRender samo, w pointermove).
  ['pointerdown', 'pointermove', 'wheel'].forEach(ev =>
    renderer.domElement.addEventListener(ev, () => requestRender(1200), { passive: true }));
  ['keydown', 'keyup'].forEach(ev => window.addEventListener(ev, () => requestRender(600), { passive: true }));

  // Rozmiar renderera z rozmiaru kontenera (także po powrocie z widoku Wnętrze 2D,
  // gdy kontener miał display:none). Rozmiar 0 pomijamy - aspect 0/0 dawał NaN w kamerze.
  // Po ponownym pokazaniu kontenera dobudowujemy scenę, jeśli update3D() ją pominęło.
  const syncSize = () => {
      const w = container.clientWidth, h = container.clientHeight;
      if (!w || !h) return;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
      if (sceneDirty) update3D();
      requestRender();
  };
  if (typeof ResizeObserver !== 'undefined') new ResizeObserver(syncSize).observe(container);
  else window.addEventListener('resize', syncSize);

  update3D();
  animate();
}

// Zdjęcie bieżącego widoku 3D do oferty: JPEG na białym tle (scena ma
// przezroczyste tło), do 1400 px szerokości. Renderujemy klatkę tuż przed
// odczytem, bo bez preserveDrawingBuffer bufor po prezentacji jest pusty.
export function captureViewerSnapshot(maxWidth = 1400) {
  if (!renderer) return null;
  try {
    renderer.render(scene, camera);
    const src = renderer.domElement;
    const k = Math.min(1, maxWidth / src.width);
    const c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(src.width * k));
    c.height = Math.max(1, Math.round(src.height * k));
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, c.width, c.height);
    ctx.drawImage(src, 0, 0, c.width, c.height);
    return c.toDataURL('image/jpeg', 0.88);
  } catch (e) {
    return null;
  }
}

// Małe "zdjęcie" pojedynczej szafki (nie całej sceny) - do miniatur na
// listach (ui/productionHub.js: Formatki grupowane wg szafki, zgłoszona
// potrzeba "realne zdjęcie 3D", nie płaski rysunek). Chwilowo: chowa
// wszystkie POZOSTAŁE szafki i ściany/podłogę, kadruje kamerę na samą
// wybraną bryłę (Box3 z jej grupy - działa identycznie dla zwykłego modułu
// i szafki narożnej, bo obie mają modGroup.userData.moduleId), renderuje
// JEDNĄ klatkę w małej rozdzielczości, odczytuje canvas, po czym przywraca
// WSZYSTKO dokładnie do stanu sprzed wywołania (widoczność, kamera,
// rozmiar bufora) - całość synchronicznie, więc użytkownik nigdy nie widzi
// pośrednich klatek ani pustego/skadrowanego widoku na żywym podglądzie.
export function captureModuleSnapshot(moduleId, size = 160) {
  if (!cabinetGroup) return null;
  const targetGroup = cabinetGroup.children.find((g) => g.userData && g.userData.moduleId === moduleId);
  if (!targetGroup) return null;
  return snapshotGroups([targetGroup], { width: size, height: size, dir: [0.85, 0.65, 1], mime: 'image/png' });
}

// Zdjęcie wybranych szafek i boków/blend/paneli (id modułów i sidePanels) z kierunku `dir`
// (wektor od środka kadru do kamery w układzie pokoju), np. osobne widoki pomieszczeń do oferty.
export function captureItemsSnapshot(ids, { width = 1600, height = 1100, dir = [1, 0.5, 1], fit = 1.15, worktops: withWorktops = false } = {}) {
  if (!cabinetGroup) return null;
  const set = new Set(ids);
  const groups = cabinetGroup.children.filter((g) => g.userData && (set.has(g.userData.moduleId) || set.has(g.userData.sidePanelId)));
  if (!groups.length) return null;
  // opcjonalnie blaty leżące na wybranych szafkach (worktops: true)
  const box = new THREE.Box3();
  groups.forEach((g) => box.expandByObject(g));
  const worktops = !withWorktops ? [] : cabinetGroup.children.filter((g) => g.userData && g.userData.worktop && new THREE.Box3().setFromObject(g).intersectsBox(box));
  return snapshotGroups([...groups, ...worktops], { width, height, dir, fit, mime: 'image/jpeg' });
}

// Wspólne dla zdjęć: chowa resztę sceny i pokój, kadruje kamerę na `targets` z kierunku `dir`,
// renderuje jedną klatkę i przywraca wszystko synchronicznie (patrz opis captureModuleSnapshot).
function snapshotGroups(targets, { width, height, dir, fit = 1.5, mime = 'image/png' }) {
  if (!renderer || !scene || !camera || !controls || !cabinetGroup) return null;
  const box = new THREE.Box3();
  targets.forEach((g) => box.expandByObject(g));
  if (box.isEmpty()) return null;

  const prevCamPos = camera.position.clone();
  const prevTarget = controls.target.clone();
  const prevAspect = camera.aspect;
  // UWAGA: renderer.domElement.width/height to bufor rysowania (już razy
  // devicePixelRatio) - setSize() przyjmuje piksele CSS, więc podanie mu z
  // powrotem tamtych liczb mnożyłoby rozmiar przez DPR przy KAŻDYM
  // przywróceniu (realny bug, złapany przy weryfikacji: bufor rósł z każdym
  // kolejnym zdjęciem). container.clientWidth/Height to te same, poprawne
  // jednostki, których używa reszta tego pliku (patrz resize listener niżej).
  const prevW = container.clientWidth;
  const prevH = container.clientHeight;
  const prevRoomVisible = roomGroup ? roomGroup.visible : null;
  const prevLabelsVisible = labelsGroup ? labelsGroup.visible : null;
  const hidden = [];

  try {
    if (roomGroup) roomGroup.visible = false;
    if (labelsGroup) labelsGroup.visible = false;
    cabinetGroup.children.forEach((g) => {
      if (!targets.includes(g) && g.visible) { hidden.push(g); g.visible = false; }
    });

    const center = box.getCenter(new THREE.Vector3());
    const diag = Math.max(box.getSize(new THREE.Vector3()).length(), 100);

    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    camera.position.copy(center).add(new THREE.Vector3(...dir).normalize().multiplyScalar(diag * fit));
    camera.lookAt(center);
    camera.updateProjectionMatrix();

    renderer.render(scene, camera);
    if (mime === 'image/png') return renderer.domElement.toDataURL('image/png');
    // JPEG na białym tle (przezroczyste tło płótna wyszłoby czarne)
    const c = document.createElement('canvas');
    c.width = renderer.domElement.width; c.height = renderer.domElement.height;
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, c.width, c.height);
    ctx.drawImage(renderer.domElement, 0, 0);
    return c.toDataURL('image/jpeg', 0.9);
  } catch (e) {
    return null;
  } finally {
    hidden.forEach((g) => { g.visible = true; });
    if (roomGroup) roomGroup.visible = prevRoomVisible;
    if (labelsGroup) labelsGroup.visible = prevLabelsVisible;
    camera.position.copy(prevCamPos);
    controls.target.copy(prevTarget);
    camera.aspect = prevAspect;
    camera.updateProjectionMatrix();
    renderer.setSize(prevW, prevH, false);
    renderer.render(scene, camera);
  }
}

// Render na żądanie: scena jest statyczna, dopóki użytkownik czegoś nie ruszy, więc
// nie ma sensu rysować 60-70 klatek na sekundę z cieniami w bezczynności (grzało
// kartę i zabierało zasoby przeglądarce). Klatki lecą, gdy kamera się porusza, przy
// każdej interakcji (mysz, kółko, klawisz) i po każdej przebudowie sceny; w
// bezczynności zostaje rzadki "oddech" (co ~0,5 s) na wypadek zmian bez zgłoszenia.
let renderActiveUntil = 0;
let measureDirty = false;
let lastIdleRender = 0;
function requestRender(ms = 1500) {
  renderActiveUntil = Math.max(renderActiveUntil, performance.now() + ms);
}
const IDLE_RENDER_MS = 500;

// Karty w tle i tak nie dostają requestAnimationFrame - sprawdzamy tylko schowany kontener.
const isViewerHidden = () => !container || container.clientWidth === 0;

function animate() {
  requestAnimationFrame(animate);
  if (isViewerHidden()) return; // widok Wnętrze 2D - nie ma czego rysować
  const now = performance.now();
  if (controls.update()) { requestRender(600); measureDirty = true; } // kamera jeszcze dojeżdża (damping)
  // Miarka: raycast i klatka tylko po ruchu myszy albo kamery, nie 60 razy na sekundę.
  if (isMeasureActive() && measureDirty) requestRender(100);
  if (now > renderActiveUntil && now - lastIdleRender < IDLE_RENDER_MS) return;
  lastIdleRender = now;
  updateWallVisibility();
  if (isMeasureActive() && measureDirty) { updateMeasureHover(); measureDirty = false; }
  renderer.render(scene, camera);
}

export function enterAlignMode(mod, el) {
  alignMode.active = true;
  alignMode.sourceMod = mod;
  alignMode.sourceEl = el;

  const banner = document.createElement('div');
  banner.className = 'view-banner view-banner-info'; // styl: global.css
  banner.innerHTML = `
      <span><i class="ti ti-magnet" aria-hidden="true"></i> Kliknij na scenie wieniec lub półkę innej szafki, do której chcesz wyrównać...</span>
      <button type="button" class="btn btn-sm">Anuluj</button>
  `;

  banner.querySelector('button').onclick = (e) => {
      e.stopPropagation();
      exitAlignMode();
  };

  // NAPRAWA: 'viewer-3d-container' nie istnieje w DOM (jedyny prawdziwy kontener
  // to '#editor-3d-container', patrz init3DViewer) - appendChild na null rzucał
  // błąd i tryb wyrównania nigdy nie pokazywał banera. Ta funkcja jest teraz
  // wołana tylko gdy widok 3D jest aktywny (patrz ui/interiorEditor.js), więc
  // `container` (moduł-scope, ustawiany w init3DViewer) jest zawsze widoczny.
  (container || document.body).appendChild(banner);
  alignMode.banner = banner;
}

function exitAlignMode() {
  alignMode.active = false;
  alignMode.sourceMod = null;
  alignMode.sourceEl = null;
  if (alignMode.banner) {
      alignMode.banner.remove();
      alignMode.banner = null;
  }
}

// Szuka w drzewie stref (core/zoneTree.js) węzła "split", którego dzielnik to
// dokładnie ten element (po id) - potrzebne, żeby wyrównanie międzymodułowe
// (enterAlignMode) mogło przesunąć półkę przez moveSplit() zamiast bezpośrednio
// nadpisywać el.y, co pozwalało wypchnąć ją poza bezpieczny zakres (patrz NAPRAWA
// przy alignMode.active niżej).
function findDividerNode(node, el) {
  if (!node) return null;
  if (node.type === 'split') {
    if (node.divider.id === el.id) return node;
    return findDividerNode(node.a, el) || findDividerNode(node.b, el);
  }
  return null;
}

function handle3DClick(event) {
  const rect = renderer.domElement.getBoundingClientRect();
  mouse.x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
  mouse.y = -((event.clientY - rect.top) / rect.height) * 2 + 1;

  if (isMeasureActive()) {
      // Przelicz punkt/snap DOKŁADNIE z współrzędnych tego kliknięcia zamiast
      // polegać na ostatnim zdarzeniu mousemove (mogło nie zdążyć się odpalić
      // tuż przed kliknięciem - dawało nieprecyzyjny/nieaktualny punkt,
      // zgłoszona prośba o precyzję).
      measureHoverMouse.copy(mouse);
      updateMeasureHover();
      handleMeasureClick();
      return;
  }

  raycaster.setFromCamera(mouse, camera);
  const intersects = raycaster.intersectObjects(cabinetGroup.children, true);

  let validHit = null;
  let data = null;

  for (let i = 0; i < intersects.length; i++) {
      const obj = intersects[i].object;
      if (obj.userData && (obj.userData.moduleId || obj.userData.sidePanelId)) {
          validHit = intersects[i];
          data = obj.userData;
          break;
      }
  }

  // „Tylko ta szafka”: klik tylko zmienia aktywny element spośród pokazanych - zaznaczenie
  // zostaje, a klik w tło niczego nie odznacza.
  if (isolation && !alignMode.active) {
      if (!validHit) return;
      const moduleId = data.moduleId || null;
      const panelId = moduleId ? null : data.sidePanelId;
      if (moduleId === state.activeModuleId && panelId === (state.activeSidePanelId || null)) return;
      state.activeModuleId = moduleId;
      state.activeSidePanelId = panelId;
      updateSidebar();
      initPropertiesPanel();
      update3D();
      return;
  }

  if (!validHit) {
      if (!event.shiftKey) {
          state.activeModuleId = null;
          state.activeSidePanelId = null;
          if (state.selectedModules) state.selectedModules.clear();
          state.selectedSidePanels = new Set();
          state.editPicks = new Set();
          updateSidebar();
          initPropertiesPanel();
          update3D();
      }
      return;
  }

  // Bok dokładany (core/state.js: addSidePanel) - w v1 klik go tylko zaznacza
  // (edycja pozycji/wymiarów wyłącznie liczbowo w panelu bocznym), bez trybu
  // przeciągania czy menu kontekstowego, jak przy module.
  if (data.sidePanelId && !data.moduleId) {
      // zaznaczenie (z grupą / Shift) ustawił już pointerdown
      if (panelPickedOnDown) { panelPickedOnDown = false; return; }
      state.activeSidePanelId = data.sidePanelId;
      state.activeModuleId = null;
      updateSidebar();
      initPropertiesPanel();
      update3D();
      return;
  }

  if (alignMode.active) {
      if (validHit && data) {
          const objHeight = validHit.object.geometry.parameters.height;
          
          if (objHeight > 50) {
              showAlert("Kliknij w element poziomy (wieniec lub półkę), a nie w pionowy bok!");
              return;
          }

          const worldPos = new THREE.Vector3();
          validHit.object.getWorldPosition(worldPos);
          const objAbsoluteY = worldPos.y;
          const targetAbsoluteBottomY = objAbsoluteY - (objHeight / 2);

          const sourceMod = alignMode.sourceMod;
          const sourceLegH = (sourceMod.legs && sourceMod.legs.active) ? (parseFloat(sourceMod.legs.height) || 0) : 0;
          const sourceModAbsoluteY = (parseFloat(sourceMod.position.y) || 0) + sourceLegH;

          const newLocalY = targetAbsoluteBottomY - sourceModAbsoluteY;

          if (newLocalY > 0 && newLocalY < parseFloat(sourceMod.dimensions.height)) {
              // NAPRAWA: samo `sourceEl.y = newLocalY` pozwalało wyrównać półkę
              // tak blisko góry/dołu szafki, że zoneTree.js przestawało ją
              // rozpoznawać jako prawidłowy podział (traciła "widoczność" we
              // Wnętrzu 2D, mimo że dane w mod.elements zostawały). moveSplit
              // z tego samego pliku co Wnętrze 2D pilnuje tego samego, bezpiecznego
              // zakresu (MIN_GAP) i przelicza resztę wnęki spójnie.
              const tree = buildZoneTree(sourceMod);
              const node = findDividerNode(tree, alignMode.sourceEl);
              if (node) {
                  moveSplit(sourceMod, node, newLocalY);
              } else {
                  alignMode.sourceEl.y = newLocalY;
              }
              update3D();
              updateSidebar();
          } else {
              showAlert("Wybrany punkt znajduje się poza zakresem wysokości tej szafki!");
          }
      }
      exitAlignMode();
      return; 
  }

  if (validHit && data) {
      const group = groupMembers(state.project, 'module', data.moduleId);
      const additive = event.shiftKey || event.ctrlKey || event.metaKey;

      if (wasSelectedOnDown) {
          if (additive) {
              const sel = clickSelection(state.project, { moduleIds: state.selectedModules, panelIds: state.selectedSidePanels, picks: state.editPicks, activeId: state.activeModuleId, activePanelId: state.activeSidePanelId }, 'module', data.moduleId, true);
              state.selectedModules = sel.moduleIds;
              state.selectedSidePanels = sel.panelIds;
                  state.editPicks = sel.picks;
              // dobranie szafki w grupie aktywnej (sel.picked) nie rusza aktywnej szafki
              if (!sel.picked && state.activeModuleId === data.moduleId) state.activeModuleId = Array.from(state.selectedModules).pop() || null;
              // szafka z grupy aktywnej blendy / boku: zaznaczenie zostaje, aktywna staje się szafka
              if (!sel.picked && !sel.removed) { state.activeModuleId = data.moduleId; state.activeSidePanelId = null; }
              updateSidebar();
              initPropertiesPanel();
              update3D();
          // klik w szafkę już zaznaczonej grupy: ta szafka staje się aktywna (jej panel
          // właściwości), a zaznaczenie wraca do samej grupy
          } else if (state.activeModuleId !== data.moduleId || state.activeSidePanelId || (state.editPicks && state.editPicks.size)
              || state.selectedModules.size + (state.selectedSidePanels?.size || 0) > group.moduleIds.length + group.panelIds.length) {
              state.selectedModules = new Set(group.moduleIds);
              state.selectedSidePanels = new Set(group.panelIds);
              state.editPicks = new Set();
              state.activeModuleId = data.moduleId;
              state.activeSidePanelId = null;
              updateSidebar();
              initPropertiesPanel();
              update3D();
          }
      }
  }
}

// Legenda materiałów (lewy dolny róg widoku 3D): który kolor płyty to który dekor / materiał
// frontu. W trybie „Kolory: materiały” wszystkie materiały w kontrastowej palecie. Kliknięcie
// pozycji podświetla ten materiał (reszta półprzezroczysta), ponowne - pokazuje wszystko.
let decorLegendEl = null;

// Zdjęcie próbki dekoru pod podświetloną pozycją legendy: zastępuje generowaną teksturę w widoku
// realistycznym, zapisane w chmurze (wspólne dla wszystkich projektów).
function decorPhotoHtml(label) {
  const photo = getDecorPhoto(label);
  let html = `<div class="decor-legend-photo" data-label="${escapeHtml(label)}"><label class="fs-xs">Zdjęcie dekoru (widok realistyczny):</label>`;
  if (photo) {
    html += `<div class="decor-legend-photo-row"><input type="number" class="input decor-legend-photo-width" min="50" max="5000" step="10" value="${photo.widthMm}" title="Rzeczywista szerokość tego, co widać na zdjęciu"><span class="fs-xs">mm szer.</span>`
      + `<select class="input decor-legend-photo-grain" title="Kierunek słojów na zdjęciu"><option value="v"${photo.grain === 'v' ? ' selected' : ''}>słoje pionowo</option><option value="h"${photo.grain === 'h' ? ' selected' : ''}>słoje poziomo</option></select></div>`;
  }
  html += `<div class="decor-legend-photo-row"><button type="button" class="btn btn-sm decor-legend-photo-pick">${photo ? 'Zmień zdjęcie' : 'Wgraj zdjęcie'}</button>`
    + (photo ? `<button type="button" class="btn btn-sm decor-legend-photo-remove">Usuń zdjęcie</button>` : '')
    + `<input type="file" class="decor-legend-photo-file" accept="image/*" hidden></div></div>`;
  return html;
}

async function saveDecorPhoto(photo) {
  if (!(await saveDecorTextureToCloud(photo))) return;
  await setDecorPhoto(photo.name, photo);
  update3D();
}

async function removeDecorPhoto(label) {
  if (!(await deleteDecorTextureFromCloud(label))) return;
  await setDecorPhoto(label, null);
  update3D();
}

function renderDecorLegend() {
  if (!container) return;
  if (!decorLegendEl) {
    decorLegendEl = document.createElement('div');
    decorLegendEl.className = 'decor-legend';
    decorLegendEl.addEventListener('click', (e) => {
      const photoBox = e.target.closest('.decor-legend-photo');
      if (photoBox) {
        if (e.target.closest('.decor-legend-photo-pick')) photoBox.querySelector('.decor-legend-photo-file').click();
        else if (e.target.closest('.decor-legend-photo-remove')) removeDecorPhoto(photoBox.getAttribute('data-label'));
        return;
      }
      const row = e.target.closest('.decor-legend-row');
      if (!row) return;
      const key = row.getAttribute('data-key');
      setHighlightKey(highlightKey === key ? null : key);
      update3D();
    });
    decorLegendEl.addEventListener('change', async (e) => {
      const photoBox = e.target.closest('.decor-legend-photo');
      if (photoBox) {
        const label = photoBox.getAttribute('data-label');
        const old = getDecorPhoto(label);
        let dataUrl = old ? old.dataUrl : null;
        if (e.target.classList.contains('decor-legend-photo-file')) {
          const file = e.target.files && e.target.files[0];
          if (!file) return;
          dataUrl = await photoFileToDataUrl(file);
          if (!dataUrl) { showAlert('❌ Nie udało się wczytać tego zdjęcia.'); return; }
        }
        if (!dataUrl) return;
        const width = photoBox.querySelector('.decor-legend-photo-width');
        const grain = photoBox.querySelector('.decor-legend-photo-grain');
        saveDecorPhoto({ name: label, dataUrl, widthMm: width ? width.value : (old ? old.widthMm : 600), grain: grain ? grain.value : (old ? old.grain : 'v') });
        return;
      }
      if (!e.target.classList.contains('decor-legend-replace-input') || !highlightKey) return;
      const name = e.target.value.trim();
      if (!name || !replaceMaterial(state.project, highlightKey, name)) return;
      // podświetlenie przechodzi na nowy materiał
      const low = name.toLowerCase();
      const next = projectDecorLegend(state.project, { all: true }).find((it) => { const l = it.label.toLowerCase(); return l === low || l.startsWith(low + ' ') || low.startsWith(l + ' '); });
      setHighlightKey(next ? next.key : null);
      update3D();
      updateSidebar();
      initPropertiesPanel();
    });
    decorLegendEl.addEventListener('keydown', (e) => {
      if ((e.key === 'Enter' || e.key === ' ') && e.target.closest('.decor-legend-row')) { e.preventDefault(); e.target.click(); }
    });
    container.appendChild(decorLegendEl);
  }
  const all = colorMode === 'materials';
  const items = projectDecorLegend(state.project, { all });
  setMaterialPalette(all ? materialPaletteMap(items) : new Map());
  if (highlightKey && !items.some((it) => it.key === highlightKey)) setHighlightKey(null);
  decorLegendEl.hidden = items.length === 0;
  if (!items.length) { decorLegendEl.innerHTML = ''; return; }
  const hex = (c) => '#' + c.toString(16).padStart(6, '0');
  const palette = materialPaletteMap(items);
  const defaults = { Korpus: mats.solid.corpus.color.getHex(), Plecy: mats.solid.hdf.color.getHex(), Front: mats.solid.front.color.getHex(), Szuflada: mats.solid.drawerBox.color.getHex(), Blat: mats.solid.worktop.color.getHex() };
  const groupNames = { Korpus: 'Płyta korpusu', Plecy: 'Plecy HDF', Front: 'Fronty', Szuflada: 'Szuflady', Blat: 'Blat' };
  let html = `<div class="decor-legend-hint">${highlightKey ? 'Kliknij ponownie, aby pokazać wszystko' : 'Kliknij materiał, aby go podświetlić'}</div>`, group = '';
  items.forEach((it) => {
    if (it.group !== group) { group = it.group; html += `<div class="decor-legend-group">${groupNames[group] || group}</div>`; }
    const color = all ? palette.get(it.key) : (it.color ?? defaults[it.group]);
    const active = highlightKey === it.key ? ' is-active' : '';
    html += `<div class="decor-legend-row${active}" data-key="${escapeHtml(it.key)}" role="button" tabindex="0"><span class="decor-legend-swatch" style="background:${hex(color)}"></span>${escapeHtml(it.label)}</div>`;
    if (active) html += `<div class="decor-legend-replace"><label class="fs-xs">Zamień w całym projekcie na:</label><input type="text" class="input decor-legend-replace-input" placeholder="wpisz albo wybierz z listy" autocomplete="off"></div>`;
    if (active && !it.key.startsWith('~')) html += decorPhotoHtml(it.label);
  });
  decorLegendEl.innerHTML = html;
  const replaceInput = decorLegendEl.querySelector('.decor-legend-replace-input');
  if (replaceInput) {
    // wiersze jak w katalogu hurtowni: [kod, nazwa, jedn., cena] - tu sama nazwa, kolejność listy zostaje
    const rows = legendMaterialSuggestions(state.project).map(l => [l, '', '', 1]);
    attachCatalogSuggest(replaceInput, async () => rows, r => r[0], { free: true });
  }
}

export function update3D() {
  scheduleCheckpoint(); // patrz core/history.js — debounce'owany checkpoint historii cofnij/wprzód
  renderInteriorEditorIfVisible(); // patrz ui/interiorEditor.js — odświeża się tylko, gdy jest widoczny
  refreshModuleInfoCard(); // karta "Informacje o szafce" w prawym panelu - na żywo po każdej zmianie
  if (!cabinetGroup) return;
  // Widok 3D schowany (Wnętrze 2D): nie przebudowujemy sceny przy każdej zmianie -
  // zrobi to ResizeObserver, gdy kontener znowu będzie widoczny (syncSize w init3DViewer).
  if (container && container.clientWidth === 0) { sceneDirty = true; return; }
  sceneDirty = false;
  renderDecorLegend();
  let isolationMoved = false;   // w trybie „Tylko ta szafka” wybrano inny element
  if (isolation) {
      const next = nextIsolation(isolation, state);
      isolationMoved = !!next && [...next.moduleIds, ...next.panelIds].some((id) => !isolation.moduleIds.has(id) && !isolation.panelIds.has(id));
      isolation = next;
      if (!next) { isolationCamera = null; paintIsolationButton(); }
  }
  if (roomGroup) roomGroup.visible = !isolation;
  // z bliska etykieta zasłaniałaby szafkę - nazwa jest w prawym panelu
  if (labelsGroup) labelsGroup.visible = showLabels && !isolation;

  while (cabinetGroup.children.length > 0) {
      const old = cabinetGroup.children[0];
      cabinetGroup.remove(old);
      disposeObject(old);
  }
  if (labelsGroup) {
      while (labelsGroup.children.length > 0) {
          const old = labelsGroup.children[0];
          labelsGroup.remove(old);
          disposeObject(old);
      }
  }
  requestRender();

  // grubość płyty liczona per szafka (dekor korpusu z grubością w nazwie - core/boardThickness.js)

  state.project.modules.forEach(mod => {
      const th = moduleBoardThickness(mod, state.project);
      recalculateLayout(mod);

      // Szafka narożna (mod.type === 'corner_cabinet', core/state.js:
      // addCornerModule) ma zupełnie inną, nieprostokątną geometrię -
      // osobna, w pełni odizolowana ścieżka renderowania (nie dotyka
      // generycznego W/H/D/innerGroup poniżej, które zakłada jeden
      // prostokątny korpus).
      if (mod.type === 'corner_cabinet') {
          renderCornerCabinet(mod, mod.id === state.activeModuleId, th, cabinetGroup, isFrontsVisible);
          return;
      }

      // Szafka pod skos (core/slopeCabinet.js) - płyty o nieprostokątnym obrysie.
      if (mod.type === 'slope_cabinet') {
          renderSlopeCabinet(mod, mod.id === state.activeModuleId, th, cabinetGroup, isFrontsVisible);
          return;
      }

      const isActive = mod.id === state.activeModuleId;
      const W = parseFloat(mod.dimensions.width);
      const H = parseFloat(mod.dimensions.height);
      const D = parseFloat(mod.dimensions.depth);
      let baseOffsetY = 0;
      if (mod.legs && mod.legs.active) baseOffsetY = parseFloat(mod.legs.height) || 100;
      
      const { worldW, worldD } = getWorldFootprint(mod);

      const modGroup = new THREE.Group();
      modGroup.userData = { moduleId: mod.id };

      // position.x/z to zawsze róg FAKTYCZNEGO odcisku modułu w pokoju (worldW/worldD,
      // nie surowe dimensions.width/depth) - dzięki temu przy rotation===0 zachowanie
      // jest identyczne jak dawniej (worldW===W, worldD===D), a przy 90/270 środek
      // bryły (wokół którego obraca się modGroup) wypada tam, gdzie faktycznie stoi
      // odcisk szafki na podłodze, zgodnie z tym co liczy drag/snap (getWorldFootprint).
      modGroup.position.set(
          (parseFloat(mod.position.x) || 0) + worldW/2,
          (parseFloat(mod.position.y) || 0) + baseOffsetY + H/2,
          (parseFloat(mod.position.z) || 0) + worldD/2
      );
      modGroup.rotation.y = -((parseFloat(mod.rotation) || 0) * Math.PI / 180);

      const innerGroup = new THREE.Group();
      innerGroup.position.set(-W/2, -H/2 - baseOffsetY, -D/2);
      modGroup.add(innerGroup);

      const posX = 0; 
      const posY = baseOffsetY; 
      const posZ = 0; 

      const cons = { joinType: 'boki_przelotowe', topType: 'pelny', traverseWidth: 100, ...(state.project.construction || {}), ...(mod.construction || {}) };
      const isTopBottomFull = cons.joinType === 'wience_przelotowe';
      const trav = getTraverseConfig(cons);

      const udCorp = { moduleId: mod.id, type: 'corpus' };
      const udBack = { moduleId: mod.id, type: 'corpus', part: 'back' }; 

      const backP = resolveBackPanel(mod, state.project);
      const backThick = backThicknessOf(mod, state.project);
      const boardOverlayBack = isBoardOverlayBack(mod, state.project);

      let sideD, tbD, backZ;
      if (backP.type === 'wpuszczane') {
          sideD = D;
          tbD = D - backP.insetOffset - backThick;
          backZ = posZ + backP.insetOffset;
      } else if (backP.type === 'nut') {
          sideD = D;
          tbD = D - backP.offset - backThick; 
          backZ = posZ + backP.offset;
      } else { 
          sideD = D - backThick;
          tbD = D - backThick;
          backZ = posZ;
      }

      const sideStartZ = posZ + D - sideD;
      const tbStartZ = posZ + D - tbD;
      const bottomSB = bottomSetbackOf(mod, state.project);   // wieniec dolny cofnięty od przodu

      if (isTopBottomFull) {
          addBox(W, th, tbD - bottomSB, posX, posY, tbStartZ, 'corpus', isActive, udCorp, innerGroup); 
          addBox(W, th, tbD, posX, posY + H - th, tbStartZ, 'corpus', isActive, udCorp, innerGroup); 
          addBox(th, H - 2*th, sideD, posX, posY + th, sideStartZ, 'corpus', isActive, udCorp, innerGroup); 
          addBox(th, H - 2*th, sideD, posX + W - th, posY + th, sideStartZ, 'corpus', isActive, udCorp, innerGroup); 
      } else {
          const ext = sideFloorExt(mod, state.project);   // bok do podłogi przy szafce na nóżkach
          addBox(th, H + ext.left, sideD, posX, posY - ext.left, sideStartZ, 'corpus', isActive, udCorp, innerGroup); 
          addBox(th, H + ext.right, sideD, posX + W - th, posY - ext.right, sideStartZ, 'corpus', isActive, udCorp, innerGroup); 
          addBox(W - 2*th, th, tbD - bottomSB, posX + th, posY, tbStartZ, 'corpus', isActive, udCorp, innerGroup); 
          
          if (cons.topType === 'pelny') {
              addBox(W - 2*th, th, tbD, posX + th, posY + H - th, tbStartZ, 'corpus', isActive, udCorp, innerGroup);
          } else if (cons.topType === 'trawersy_poziom') {
              if (trav.front.active) addBox(W - 2*th, th, trav.front.width, posX + th, posY + H - th, posZ + D - trav.front.width, 'corpus', isActive, udCorp, innerGroup);
              if (trav.rear.active) addBox(W - 2*th, th, trav.rear.width, posX + th, posY + H - th, tbStartZ, 'corpus', isActive, udCorp, innerGroup);
          } else if (cons.topType === 'trawersy_pion') {
              if (trav.front.active) addBox(W - 2*th, trav.front.width, th, posX + th, posY + H - trav.front.width, posZ + D - th, 'corpus', isActive, udCorp, innerGroup);
              if (trav.rear.active) addBox(W - 2*th, trav.rear.width, th, posX + th, posY + H - trav.rear.width, tbStartZ, 'corpus', isActive, udCorp, innerGroup);
          }
      }

      // Plecy wpuszczane: płyta korpusu między bokami, za wieńcami - na całą wysokość.
      if (backP.type === 'brak') { /* bez pleców */ }
      else if (backP.type === 'wpuszczane') addBox(W - 2*th, H, backThick, posX + th, posY, backZ, 'corpus', isActive, udBack, innerGroup);
      else if (boardOverlayBack) addBox(W, H, backThick, posX, posY, backZ, 'corpus', isActive, udBack, innerGroup);
      else addBox(W - 4, H - 4, backThick, posX + 2, posY + 2, backZ, 'hdf', isActive, udBack, innerGroup);

      // Zawieszki Camar 818 (core/hanger.js): lewa i prawa za plecami wpuszczanymi, w szczelinie
      // cofnięcia; trzy kołki Ø10 wchodzą w boki (osie 5 mm od lica pleców w stronę tyłu).
      const hg = hangerGeometry(mod, state.project);
      if (hg) {
          const HG = HANGER_818;
          const udHg = { moduleId: mod.id, type: 'corpus', part: 'hanger' };
          const bodyZ = backZ - HG.bodyThickness;
          const bodyH = HG.bodyHeight;
          const bodyY = posY + H - hg.bodyBottomFromTop;
          [[true, posX + th], [false, posX + W - th]].forEach(([left, faceX]) => {
              const bodyX = left ? faceX + HG.backHoleFromSide - HG.bodyWidth / 2 : faceX - HG.backHoleFromSide - HG.bodyWidth / 2;
              addBox(HG.bodyWidth, bodyH, HG.bodyThickness, bodyX, bodyY, bodyZ, 'hanger', isActive, udHg, innerGroup);
              // kołki: od lica boku do korpusu zawieszki (w głąb boku - kołek 12,5 mm)
              const pinLen = HG.backHoleFromSide - HG.bodyWidth / 2;
              // Okrągłe otwory Ø10 w licu wewnętrznym boku (ciemne krążki) i okrągłe kołki Ø8 wchodzące w nie.
              const dirIn = left ? 1 : -1;   // od lica boku do wnętrza korpusu
              hg.pinsFromTop.forEach((d) => {
                  const py = posY + H - d, pz = posZ + hg.pinFromRear;
                  addHangerHole(HG.pinDiameter / 2, 0.6, faceX + dirIn * 0.3, py, pz, 'x', innerGroup);
                  addHangerPin(4, pinLen + HG.pinDepth, left ? faceX - HG.pinDepth + (pinLen + HG.pinDepth) / 2 : faceX - pinLen + (pinLen + HG.pinDepth) / 2, py, pz, 'x', innerGroup);
              });
              // Okrągłe otwory Ø12 w plecach pod śruby regulacji (przelotowe).
              hg.backHolesFromTop.forEach((d) => {
                  addHangerHole(HG.backHoleDiameter / 2, backThick + 0.6, faceX + dirIn * HG.backHoleFromSide, posY + H - d, backZ + backThick / 2, 'z', innerGroup);
              });
          });
      }

      const hwAxis = isTopBottomFull ? 'y' : 'x';
      const jointXs = [posX + th/2, posX + W - th/2];
      
      jointXs.forEach(jx => {
          const bottomY = posY + th/2;
          const rearZ = tbStartZ + 37;
          const rearDowelZ = tbStartZ + 69;
          
          addHardware('screw', jx, bottomY, posZ + D - 37 - bottomSB, hwAxis, innerGroup);
          addHardware('dowel', jx, bottomY, posZ + D - 69 - bottomSB, hwAxis, innerGroup);
          addHardware('screw', jx, bottomY, rearZ, hwAxis, innerGroup);
          addHardware('dowel', jx, bottomY, rearDowelZ, hwAxis, innerGroup);
          
          if (cons.topType === 'pelny') {
              const topY = posY + H - th/2;
              addHardware('screw', jx, topY, posZ + D - 37, hwAxis, innerGroup);
              addHardware('dowel', jx, topY, posZ + D - 69, hwAxis, innerGroup);
              addHardware('screw', jx, topY, rearZ, hwAxis, innerGroup);
              addHardware('dowel', jx, topY, rearDowelZ, hwAxis, innerGroup);
          } else if (cons.topType === 'trawersy_poziom') {
              const topY = posY + H - th/2;
              if (trav.front.active) { addHardware('screw', jx, topY, posZ + D - 37, hwAxis, innerGroup); addHardware('dowel', jx, topY, posZ + D - 69, hwAxis, innerGroup); }
              if (trav.rear.active) { addHardware('screw', jx, topY, rearZ, hwAxis, innerGroup); addHardware('dowel', jx, topY, rearDowelZ, hwAxis, innerGroup); }
          } else if (cons.topType === 'trawersy_pion') {
              const topY = posY + H - 37;
              const topDowelY = posY + H - 69;
              if (trav.front.active) { addHardware('screw', jx, topY, posZ + D - th/2, 'x', innerGroup); addHardware('dowel', jx, topDowelY, posZ + D - th/2, 'x', innerGroup); }
              if (trav.rear.active) { addHardware('screw', jx, topY, tbStartZ + th/2, 'x', innerGroup); addHardware('dowel', jx, topDowelY, tbStartZ + th/2, 'x', innerGroup); }
          }
      });

      const modFront = { ...(state.project.front || {}), ...(mod.front || {}) };
      const isInsetFront = modFront.type === 'wpuszczane';

      const innerZ = backP.type === 'nakladane' ? posZ + backThick : backZ + backThick;
      // Front wpuszczany wjeżdża w głąb korpusu o swoją grubość (th), więc półki/przegrody
      // muszą się przed nim zatrzymać — inaczej kolidowałyby z nim w tym samym miejscu, gdzie
      // engine/cabinet.js (getInteriorParts) już skraca ich formatki o tę samą wartość.
      const shelfDepth = (posZ + D - 2 - (isInsetFront ? th : 0)) - innerZ;
      // Część bez frontów (otwarty regał): półka / przegroda do lica korpusu, nie w głębi.
      const elDepth = (el) => (isInsetFront && isOpenFlush(mod, el) ? shelfDepth + th : shelfDepth);

      if (mod.elements) {
          mod.elements.forEach((el) => {
              const udElement = { moduleId: mod.id, type: el.typ === 'front' ? 'front' : 'shelf', elementId: el.id };

              if (el.typ === 'poziom') {
                  addBox(el.w, el.h, elDepth(el), posX + el.x, posY + el.y, innerZ, 'shelf', isActive, udElement, innerGroup);
                  // Listwa usztywniająca od spodu, przy tylnej krawędzi (core/shelfStiffener.js).
                  const stiff = shelfStiffener(mod, el, state.project);
                  if (stiff) addBox(el.w, stiff.height, stiff.thickness, posX + el.x, posY + el.y - stiff.height, innerZ, 'shelf', isActive, udElement, innerGroup);

                  if (isXrayMode) {
                      const isStruct = el.isStructural;
                      const frontHoleZ = posZ + D - 37; // 37 mm od przedniej krawędzi boku, jak prowadniki i rysunek 2D
                      const rearHoleZ = innerZ + 37;
                      const holeZs = [frontHoleZ, rearHoleZ]; 
                      
                      const leftHoleX = posX + el.x - th/2;
                      const rightHoleX = posX + el.x + el.w + th/2;

                      holeZs.forEach(hz => {
                          if (isStruct) {
                              const holeY = posY + el.y + el.h / 2; 
                              const dowelZ = hz === frontHoleZ ? hz - 32 : hz + 32;
                              addHole(1.5, th, leftHoleX, holeY, hz, 'x', innerGroup); 
                              addHole(1.5, th, rightHoleX, holeY, hz, 'x', innerGroup); 
                              addHardware('screw', leftHoleX, holeY, hz, 'x', innerGroup); 
                              addHardware('screw', rightHoleX, holeY, hz, 'x', innerGroup); 
                              
                              addHole(4.0, th, leftHoleX, holeY, dowelZ, 'x', innerGroup); 
                              addHole(4.0, th, rightHoleX, holeY, dowelZ, 'x', innerGroup); 
                              addHardware('dowel', leftHoleX, holeY, dowelZ, 'x', innerGroup); 
                              addHardware('dowel', rightHoleX, holeY, dowelZ, 'x', innerGroup); 
                          } else {
                              // Cały rząd regulacji (-32 / 0 / +32) jak na rysunku boku 2D,
                              // podpórka w środkowym otworze.
                              const supportY = posY + el.y - SHELF_PIN_DROP;
                              SHELF_PIN_OFFSETS.forEach((dy) => {
                                  addHole(2.5, th, leftHoleX, supportY + dy, hz, 'x', innerGroup);
                                  addHole(2.5, th, rightHoleX, supportY + dy, hz, 'x', innerGroup);
                              });
                              addHardware('support', leftHoleX + th/2 + 4, supportY, hz, 'x', innerGroup); 
                              addHardware('support', rightHoleX - th/2 - 4, supportY, hz, 'x', innerGroup); 
                          }
                      });
                  }
              } 
              else if (el.typ === 'pion') {
                  addBox(el.w, el.h, elDepth(el), posX + el.x, posY + el.y, innerZ, 'shelf', isActive, udElement, innerGroup);

                  // Mocowanie na kołek+wkręt (patrz core/zoneTree.js: toggleStructural) -
                  // analogicznie do konstrukcyjnej półki (wyżej, oś X przez bok), tylko
                  // obrócone o 90°: wkręt/kołek idzie PIONOWO (oś 'y') przez wieniec/półkę
                  // nad i pod przegrodą, w jej własną krawędź (el.y i el.y+el.h - to, co
                  // faktycznie tam jest, korpus albo sąsiednia półka, wynika już z tego,
                  // że pion zawsze w pełni rozpina swoją wnękę, patrz core/zoneTree.js).
                  if (isXrayMode && el.isStructural) {
                      const frontHoleZ = posZ + D - 37; // 37 mm od przedniej krawędzi boku, jak prowadniki i rysunek 2D
                      const rearHoleZ = innerZ + 37;
                      const holeZs = [frontHoleZ, rearHoleZ];

                      const bottomHoleY = posY + el.y - th/2;
                      const topHoleY = posY + el.y + el.h + th/2;
                      const holeX = posX + el.x + el.w / 2;

                      holeZs.forEach(hz => {
                          const dowelZ = hz === frontHoleZ ? hz - 32 : hz + 32;
                          addHole(1.5, th, holeX, bottomHoleY, hz, 'y', innerGroup);
                          addHole(1.5, th, holeX, topHoleY, hz, 'y', innerGroup);
                          addHardware('screw', holeX, bottomHoleY, hz, 'y', innerGroup);
                          addHardware('screw', holeX, topHoleY, hz, 'y', innerGroup);

                          addHole(4.0, th, holeX, bottomHoleY, dowelZ, 'y', innerGroup);
                          addHole(4.0, th, holeX, topHoleY, dowelZ, 'y', innerGroup);
                          addHardware('dowel', holeX, bottomHoleY, dowelZ, 'y', innerGroup);
                          addHardware('dowel', holeX, topHoleY, dowelZ, 'y', innerGroup);
                      });
                  }
              }
              else if (el.typ === 'front') {
                  const isInternal = el.subtype === 'szuflada-wewnetrzna';
                  
                  // Ukryte fronty znikają, ale SKRZYNKI SZUFLAD zostają (widać wtedy, co jest za frontem);
                  // drzwi bez frontu nie mają nic do pokazania.
                  if (!isFrontsVisible && !isInternal && !el.subtype.includes('szuflada')) {
                      return; 
                  }

                  let innerFrontThick = 18;
                  const frontTh = frontThickness(el, state.project);
                  let innerSetback = 0;
                  let zForFront;

                  if (isInternal) {
                      innerFrontThick = parseFloat(el.innerFrontThickness ?? 18);
                      innerSetback = parseFloat(el.innerSetback ?? 2);
                      zForFront = posZ + D - innerSetback - innerFrontThick;
                  } else if (isInsetFront) {
                      // Front wpuszczany siedzi W otworze korpusu (lico w linii z bokami),
                      // a nie przed nim jak nakładany — cofnięty o własną grubość.
                      zForFront = posZ + D - frontTh;
                  } else {
                      zForFront = posZ + D + frontBodyGap(modFront);
                  }
                  
                  if (isFrontsVisible || isInternal) {
                      addBox(el.w, el.h, isInternal ? innerFrontThick : frontTh, posX + el.x, posY + el.y, zForFront, 'front', isActive, udElement, innerGroup);
                  }

                  if (el.subtype.includes('szuflada')) {
                      if (isXrayMode || !isFrontsVisible) {
                          // Wnęka, głębokość (NL) i skrzynka - wspólne z listą formatek i okuć
                          // (core/drawerSpec.js); skrzynka wyśrodkowana we wnęce w świetle.
                          const spec = drawerSpec(mod, el, state.project);
                          const { system: sysName, simulatedSpace, openingX0, openingX1, openingW: innerWidth } = spec;
                          const drawerComps = spec.comps;
                          // NAPRAWA: korekta "dolnego frontu" w calculateDrawerHoles ma sens tylko dla
                          // frontu nakładanego, zjeżdżającego na wieniec dolny. Front wpuszczany ma już
                          // poprawne el.y liczone od wnętrza (core/layout.js). Sprawdzamy geometrię
                          // (baseZone.minY ~ th), nie tag "boundBottom" - starsze projekty (import AI)
                          // budują baseZone bez tego taga wcale.
                          // Czoło szuflady wewnętrznej też stoi w świetle korpusu (isBottomOverlayFront).
                          const isBottomOverlay = isBottomOverlayFront(el, th, isInsetFront);
                          const fcMerged = frontClearance(mod, state.project);
                          // NL z doboru szuflady - MOVENTO ma tylne otwory prowadnicy zależne od długości.
                          // Szuflada wewnętrzna drewniana: prowadnica od dołu szczeliny czoła (drawerBaseY).
                          const holeY = drawerComps?.woodenBox && isInternal ? drawerBaseY(el, th, isInsetFront) : el.y;
                          const dHoles = calculateDrawerHoles(sysName, holeY, simulatedSpace, th, el.frontIndex, isBottomOverlay, spec.nl, el.baseZone ? (parseFloat(el.baseZone.minY) || 0) + (parseFloat(el.baseZone.offsetBottom) || 0) : null, fcMerged, drawerComps?.back?.variantType);

                          if (drawerComps && drawerComps.woodenBox) {
                              // MOVENTO: skrzynka z płyty (core/drawerMath.js) - boki na całą
                              // długość SKL, dno między bokami podniesione o wcięcie, tył i czoło
                              // wewnętrzne na dnie. Spód boków luz nad dołem wnęki.
                              const t = drawerComps.sideThickness;
                              const dw = drawerComps.bottom.width;
                              const L = drawerComps.sides.length;
                              const sH = drawerComps.sideHeight;
                              const bH = drawerComps.back.height;
                              const dX = posX + openingX0 + (innerWidth - dw) / 2;
                              const dY = posY + drawerBaseY(el, th, isInsetFront) + drawerComps.bottomClearance;
                              const bY = dY + drawerComps.bottomRecess;
                              const boxStartZ = zForFront - L;
                              addBox(t, sH, L, dX - t, dY, boxStartZ, 'drawerBox', isActive, udElement, innerGroup);
                              addBox(t, sH, L, dX + dw, dY, boxStartZ, 'drawerBox', isActive, udElement, innerGroup);
                              addBox(dw, t, L, dX, bY, boxStartZ, 'drawerBox', isActive, udElement, innerGroup);
                              addBox(dw, bH, t, dX, bY + t, boxStartZ, 'drawerBox', isActive, udElement, innerGroup);
                              addBox(dw, bH, t, dX, bY + t, zForFront - t, 'drawerBox', isActive, udElement, innerGroup);
                          } else if (drawerComps) {
                              const NL = drawerComps.nominalLength;
                              const dw = drawerComps.bottom.width;
                              const dh = drawerComps.back.height;

                              // NAPRAWA: analogicznie do innerWidth wyżej - el.x to lewa krawędź
                              // FRONTU, która też przesuwa się między nakładanym a wpuszczanym
                              // (core/layout.js). Pudło szuflady centrujemy względem wnętrza
                              // KORPUSU (posX + th), nie względem frontu, żeby się nie przesuwało
                              // w bok przy samej zmianie stylu frontu.
                              const dX = posX + openingX0 + (innerWidth - dw) / 2;

                              // NAPRAWA: dno szuflady ma siedzieć tuż nad wieńcem dolnym korpusu
                              // (albo tuż nad frontem szuflady niżej w stosie), nie kilkanaście mm
                              // wyżej. Poprzednia wersja liczyła to od wysokości otworu montażowego
                              // prowadnicy (dHoles) pomniejszonej o stałe 33.5mm — ta liczba to w
                              // rzeczywistości pozycja śrub mocujących FRONT (frontHolesBase z
                              // core/drawerSystems.js), skopiowana tu przez pomyłkę i bez związku
                              // z wysokością samej prowadnicy. Efekt: szuflada renderowała się
                              // zawyżona względem realnie dostępnego miejsca w korpusie.
                              //
                              // NAPRAWA 2: korekta "+th" ma sens TYLKO gdy front na dole stosu jest
                              // nakładany na wieniec dolny (wtedy el.y sam w sobie jest zaniżone o
                              // th-luz, bo front "zjeżdża" na wieniec — patrz core/layout.js, gałąź
                              // isBottomOuter) — pudło szuflady i tak siedzi na wieńcu, niezależnie
                              // od stylu frontu. Front wpuszczany NIE zjeżdża na wieniec (el.y jest
                              // już poprawne, liczone od wnętrza), więc doliczanie tu drugi raz "th"
                              // podnosiło samo pudło o całą grubość płyty ponad realną pozycję —
                              // widoczne w 3D jako "unosząca się" szuflada przy zmianie frontu na
                              // wpuszczany, mimo że wymiary formatek (cutlist) się nie zmieniały.
                              // (isBottomOuter policzone wyżej, przy dHoles - ten sam front/wnęka)
                              const dY = posY + el.y + (isBottomOverlay ? th : 0);

                              const boxStartZ = zForFront - NL;

                              addBox(dw, 16, NL, dX, dY, boxStartZ, 'drawerBox', isActive, udElement, innerGroup); 
                              addBox(drawerComps.back.width, dh, 16, dX + (dw - drawerComps.back.width)/2, dY + 16, boxStartZ, 'drawerBox', isActive, udElement, innerGroup); 
                              addBox(16, dh, NL, dX - 16, dY + 16, boxStartZ, 'drawerBox', isActive, udElement, innerGroup); 
                              addBox(16, dh, NL, dX + dw, dY + 16, boxStartZ, 'drawerBox', isActive, udElement, innerGroup); 
                          }

                          if (dHoles && dHoles.slideSideHoles) {
                              const slideZOffset = isInternal ? (innerFrontThick + innerSetback) : 0; 
                              // Prowadnice na ścianach wnęki (bok albo przegroda), nie przy krawędzi frontu.
                              const leftHoleX = posX + openingX0 - th/2;
                              const rightHoleX = posX + openingX1 + th/2;

                              dHoles.slideSideHoles.forEach(h => {
                                  let calcY = isTopBottomFull ? h.y - th : h.y;
                                  addHole(2.5, th, leftHoleX, posY + calcY, posZ + D - h.x - slideZOffset, 'x', innerGroup); 
                                  addHole(2.5, th, rightHoleX, posY + calcY, posZ + D - h.x - slideZOffset, 'x', innerGroup); 
                              });
                          }
                          if (dHoles && dHoles.frontHoles && (isFrontsVisible || isInternal)) {
                              dHoles.frontHoles.forEach(h => {
                                  let calcY = isTopBottomFull ? el.y + h.y - th : el.y + h.y;
                                  addHole(2.5, 12, posX + el.x + (h.xOffsetLeft || 20.5), posY + calcY, zForFront + (isInternal ? innerFrontThick/2 : 9), 'z', innerGroup); 
                                  addHole(2.5, 12, posX + el.x + el.w - (h.xOffsetRight || 20.5), posY + calcY, zForFront + (isInternal ? innerFrontThick/2 : 9), 'z', innerGroup); 
                              });
                          }
                      }
                  }
                  
                  else if (el.subtype.includes('drzwi')) {
                      if (isXrayMode) {
                          // Te same przeszkody co rysunek wierceń (engine/cabinet.js): szafki w tym samym X, Z i obrocie.
                          const obstacles = stackedHingeObstacles(mod, state.project.modules, th);

                          const side = el.subtype === 'drzwi-lp' ? (el.id.includes('-L-') ? 'left' : 'right') : (el.openingSide || 'left');
                          // Klapa do góry: puszki przy górnej krawędzi (core/liftFlap.js).
                          if (isFlap(el)) {
                              const topY = isTopBottomFull ? el.y + el.h - th : el.y + el.h;
                              flapHinges(el).forEach(h => addHole(17.5, 13, posX + el.x + h.x, posY + topY - h.yFromTop, zForFront + 6.5, 'z', innerGroup));
                          }
                          const hinges = isFlap(el) ? [] : calculateHinges(el, th, obstacles, side);
                          
                          hinges.forEach(h => {
                              let calcY = isTopBottomFull ? el.y + h.relY - th : el.y + h.relY;
                              const isLeft = side === 'left';
                              const cupX = isLeft ? el.x + h.cupXOffset : el.x + el.w - h.cupXOffset;

                              addHole(17.5, 13, posX + cupX, posY + calcY, zForFront + 6.5, 'z', innerGroup);

                              // Szafka ślepa, drzwi od strony narożnika: prowadnik zawiasu równoległego
                              // na tylnej płaszczyźnie listwy / zaślepki (core/blindCorner.js).
                              const bg = blindGeometry(mod, state.project);
                              if (bg && bg.mount !== 'bok' && side === bg.side) {
                                  const edgeX = bg.mount === 'listwa'
                                      ? (bg.side === 'left' ? bg.stileX1 - PARALLEL_PLATE_INSET : bg.stileX0 + PARALLEL_PLATE_INSET)
                                      : (bg.side === 'left' ? bg.panelX1 - PARALLEL_PLATE_INSET : bg.panelX0 + PARALLEL_PLATE_INSET);
                                  const plateZ = bg.mount === 'listwa' ? posZ + D - th : posZ + D + frontBodyGap(modFront);
                                  addHole(2.5, 10, posX + edgeX, posY + calcY - 16, plateZ, 'z', innerGroup, 'plate');
                                  addHole(2.5, 10, posX + edgeX, posY + calcY + 16, plateZ, 'z', innerGroup, 'plate');
                                  return;
                              }
                              const plateX = isLeft ? posX + el.x - th/2 : posX + el.x + el.w + th/2;
                              addHole(2.5, th, plateX, posY + calcY - 16, posZ + D - 37, 'x', innerGroup, 'plate');
                              addHole(2.5, th, plateX, posY + calcY + 16, posZ + D - 37, 'x', innerGroup, 'plate');
                          });
                      }
                  }
              }
          });
      }

      // Szafka ślepa: zaślepka części ślepej w płaszczyźnie frontów (core/blindCorner.js).
      const blindPanel = isFrontsVisible ? getBlindPanel(mod, state.project) : null;
      if (blindPanel) {
          const zBlind = isInsetFront ? posZ + D - th : posZ + D + frontBodyGap(modFront);
          addBox(blindPanel.w, blindPanel.h, th, posX + blindPanel.x, posY + blindPanel.y, zBlind, 'front', isActive, { moduleId: mod.id, type: 'front' }, innerGroup);
      }
      // Listwa szafki ślepej między wieńcami (mocowanie drzwi i zaślepki).
      const blindStile = getBlindStile(mod, state.project);
      if (blindStile) {
          addBox(blindStile.w, blindStile.h, blindStile.thickness, posX + blindStile.x, posY + blindStile.y, posZ + D - blindStile.thickness, 'corpus', isActive, udCorp, innerGroup);
      }

      // Nóżki i cokół (wspólne ze szafką pod skos - meshBuilders.js: addLegsAndPlinth).
      addLegsAndPlinth(mod, W, D, th, isActive, innerGroup);

      cabinetGroup.add(modGroup);
  });

  // Etykiety nazw szafek (toggleLabelsBtn niżej) - osobny, prosty przebieg po
  // modułach zamiast wpięcia w pętlę wyżej: ta pętla ma wczesny `return` dla
  // szafki narożnej (osobna, nieprostokątna ścieżka renderowania), więc
  // etykieta w środku niej zostałaby pominięta dla narożników. getWorldFootprint
  // (core/layout.js) liczy odcisk na podłodze identycznie dla obu typów (już
  // uwzględnia narożnik jako legA×legB), więc pozycja środka i wysokość górnej
  // krawędzi liczą się tu tym samym, jednym wzorem dla każdej szafki.
  if (labelsGroup) {
      state.project.modules.filter(m => !isolation || isolation.moduleIds.has(m.id)).forEach(mod => {
          const { worldW, worldD } = getWorldFootprint(mod);
          const centerX = (parseFloat(mod.position.x) || 0) + worldW / 2;
          const centerZ = (parseFloat(mod.position.z) || 0) + worldD / 2;
          const legH = (mod.legs && mod.legs.active) ? (parseFloat(mod.legs.height) || 100) : 0;
          const topY = (parseFloat(mod.position.y) || 0) + legH + (parseFloat(mod.dimensions.height) || 720);

          const label = createLabelSprite(mod.name || 'Szafka');
          label.position.set(centerX, topY + 90, centerZ);
          labelsGroup.add(label);
      });
  }

  rebuildDimensions();

  // Boki dokładane (core/state.js: addSidePanel) - samodzielne, płaskie
  // obiekty projektu (NIE dzieci żadnego modGroup, jak blenda), bo mają
  // obejmować kilka modułów naraz i sięgać niezależnie od podłogi do sufitu.
  // Ta sama sztuczka co przy module: position.x/z to róg FAKTYCZNEGO odcisku
  // po uwzględnieniu obrotu (getWorldFootprint działa na tym obiekcie bez
  // zmian, bo ma ten sam kształt dimensions/rotation co moduł).
  {
      // Domknięte narożniki cokołu (engine/plinthRuns.js) - pod szafkami cokół rysuje addLegsAndPlinth,
      // tu tylko kawałki dołożone w narożniku między prostopadłymi biegami.
      buildPlinthRuns(state.project).forEach(run => run.cornerFills.forEach(f => {
          addBox(f.x1 - f.x0, run.h, f.z1 - f.z0, f.x0, run.y + 0.5, f.z0, 'plinth', false,
              { moduleId: run.mods[0].id, type: 'plinth' }, cabinetGroup);
      }));
      if (isWorktopsVisible) worktopBoxes(state.project).forEach(b => {
          const w = b.x1 - b.x0, d = b.z1 - b.z0, h = b.y1 - b.y0;
          // dekor „Blat” projektu daje kolor i strukturę (core/decorColors.js: partMaterial)
          addBox(w, h, d, b.x0, b.y0, b.z0, 'worktop', false, { worktop: true }, cabinetGroup);
      });
      // Przy dobranych Shiftem elementach grupy aktywnej szafki podświetlone są tylko dobrane blendy / boki.
      const pickedSel = pickedSelection(state.project, { picks: state.editPicks }, state.activeModuleId);
      (state.project.sidePanels || []).forEach(panel => {
          if (panel.kind === 'blenda' ? !isBlendsVisible : panel.kind === 'zmywarka' ? false : !isSidePanelsVisible) return;
          const dimmedByPicks = pickedSel && pickedSel.groupPanelIds.has(panel.id) && !pickedSel.panelIds.has(panel.id);
          const isActiveSide = panel.id === state.activeSidePanelId || (!dimmedByPicks && !!(state.selectedSidePanels && state.selectedSidePanels.has(panel.id)));
          const { worldW, worldD } = getWorldFootprint(panel);
          const x = parseFloat(panel.position?.x) || 0;
          const y = parseFloat(panel.position?.y) || 0;
          const z = parseFloat(panel.position?.z) || 0;
          const H = parseFloat(panel.dimensions?.height) || 0;
          const W = parseFloat(panel.dimensions?.width) || 18;
          const D = parseFloat(panel.dimensions?.depth) || 600;

          const panelGroup = new THREE.Group();
          panelGroup.userData = { sidePanelId: panel.id };
          panelGroup.position.set(x + worldW / 2, y + H / 2, z + worldD / 2);
          panelGroup.rotation.y = -((parseFloat(panel.rotation) || 0) * Math.PI / 180);

          if (panel.kind === 'zmywarka') {
              // zmywarka do zabudowy (core/dishwasher.js): urządzenie, wieniec, front, cokół
              const g = dishwasherGeometry(panel, state.project);
              const ud = { sidePanelId: panel.id };
              const bx = (b, type, d, z, u = ud) => addBox(b.w, b.h, d, b.x - W / 2, b.y - H / 2, z - D / 2, type, isActiveSide, u, panelGroup);
              bx(g.appliance, 'appliance', g.appliance.d, g.appliance.z);
              if (g.top) bx({ x: 0, w: g.W, y: g.top.y, h: g.top.h }, 'corpus', g.D, 0);
              if (isFrontsVisible) bx(g.front, 'front', g.front.th, g.front.z);
              if (g.plinth) bx(g.plinth, 'plinth', g.plinth.th, g.plinth.z, { sidePanelId: panel.id, type: 'plinth' });
          } else if (panel.kind === 'blenda') {
              // czoło z przodu (+Z) i kołnierz mocujący za nim, przy wskazanej krawędzi
              const ud = { sidePanelId: panel.id };
              const bth = parseFloat(state.project.materials?.boardThickness) || 18;
              addBox(W, H, bth, -W / 2, -H / 2, D / 2 - bth, 'front', isActiveSide, ud, panelGroup);
              const fl = panel.flange || 'prawa';
              const fd = D - bth;
              if (fl !== 'brak' && fd > 0) {
                  if (fl === 'lewa') addBox(bth, H, fd, -W / 2, -H / 2, -D / 2, 'corpus', isActiveSide, ud, panelGroup);
                  else if (fl === 'prawa') addBox(bth, H, fd, W / 2 - bth, -H / 2, -D / 2, 'corpus', isActiveSide, ud, panelGroup);
                  else if (fl === 'gora') addBox(W, bth, fd, -W / 2, H / 2 - bth, -D / 2, 'corpus', isActiveSide, ud, panelGroup);
                  else addBox(W, bth, fd, -W / 2, -H / 2, -D / 2, 'corpus', isActiveSide, ud, panelGroup);
              }
          } else {
              // panel poziomy z płyty korpusu (albo w materiale frontów - horizontalPanelType), bok dokładany w dekorze frontów
              addBox(W, H, D, -W / 2, -H / 2, -D / 2, panel.kind === 'poziomy' ? horizontalPanelType(panel) : 'front', isActiveSide, { sidePanelId: panel.id }, panelGroup);
          }

          cabinetGroup.add(panelGroup);
      });
  }

  // „Tylko ta szafka”: reszta wypada ze sceny (nie samo .visible - raycast i miarka
  // trafiają też w niewidoczne bryły).
  if (isolation) {
      cabinetGroup.children.slice().forEach((g) => {
          const { moduleId, sidePanelId, type } = g.userData || {};
          if (type !== 'plinth' && (isolation.moduleIds.has(moduleId) || isolation.panelIds.has(sidePanelId))) return;
          cabinetGroup.remove(g);
          disposeObject(g);
      });
  }

  // Macierze świata nowych brył od razu, nie dopiero przy najbliższej klatce: raycast
  // (kliknięcie tuż po przebudowie w pointerdown, miarka) czyta matrixWorld, a klatka
  // nie zawsze zdąży się narysować między pointerdown i pointerup.
  cabinetGroup.updateMatrixWorld(true);
  if (labelsGroup) labelsGroup.updateMatrixWorld(true);
  if (isolationMoved) setCameraView('selection');
}