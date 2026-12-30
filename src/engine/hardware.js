// src/engine/hardware.js
//
// Lista okuć projektu (nóżki, złącza, komplety szuflad, zawiasy, okleina) - wydzielona
// z engine/cabinet.js. Czyta zagregowaną listę formatek z calculateAllProjectParts().
import { state } from "../core/state.js";
import { drawerHardwareKey } from "../core/drawerMath.js";
import { drawerSpec } from "../core/drawerSpec.js";
import { calculateHinges } from "../core/hingeMath.js";
import { getSlopeDrawerHardware, getSlopeFronts, getSlopeJoin } from "../core/slopeCabinet.js";
import { edgeBandingByDecor, EDGE_BANDING_RESERVE } from "./edgeBanding.js";
import { recalculateAllLayouts } from "../core/layout.js";
import { calculateAllProjectParts } from "./cabinet.js";
import { getExcludedChoices, narrowProjectByChoice } from "../core/furnitureGroups.js";
import { getCabinetPanels } from "./cabinetDrillings.js";
import { getCornerPanels } from "./cornerDrillings.js";
import { getSlopePanels } from "./slopeDrillings.js";
import { getBlindCorner, blindGeometry, BLIND_MOUNTS } from "../core/blindCorner.js";
import { getCornerFitting } from "../core/cornerFittings.js";
import { cornerHingeName } from "../core/cornerHinge.js";
import { wardrobeRodLength } from "../core/slopeNiche.js";
import { hangerHardware } from "../core/hanger.js";
import { moduleBoardThickness } from "../core/boardThickness.js";
import { isFlap, flapHardware } from "../core/liftFlap.js";
import { frontThickness } from "../core/boardThickness.js";
import { collectDrawers, innerFrontPurchases, profileKerf } from "../core/drawerAssembly.js";

// Lista okuć tylko z zaznaczonych mebli (project.partsSelection - ten sam wybór co w liście formatek):
// liczy od nowa na kopii projektu, żeby zawiasy między szafkami, cokół i okleina wyszły jak dla tego zakresu.
export function calculateSelectedHardware() {
  const full = state.project;
  const narrowed = narrowProjectByChoice(full, getExcludedChoices(full));
  if (narrowed === full) return calculateProjectHardware();
  state.project = narrowed;
  try {
    return calculateProjectHardware();
  } finally {
    state.project = full;
  }
}

export function calculateProjectHardware() {
  recalculateAllLayouts();

  const config = state.project;
  const hardwareList = {};

  config.modules.forEach(mod => {
    const board = moduleBoardThickness(mod, config);

    if (mod.legs && mod.legs.active) {
      const legH = parseFloat(mod.legs.height) || 100;
      const legOverrides = mod.legs.heightOverrides || {};
      // Każda nóżka liczona osobno wg swojej (ew. nadpisanej) wysokości — patrz
      // ui/properties.js "Nóżki — wysokości ręczne" — żeby lista zakupów odzwierciedlała
      // realny komplet (np. 3x H-100 + 1x H-90), a nie zawsze 4x ten sam model.
      // Szafka narożna ma 5 nóżek (kształt L ma 5 wypukłych rogów podłogi,
      // patrz render/cornerCabinet3d.js: renderCornerCabinet) - bez nadpisań per-nóżka.
      const legCount = mod.type === 'corner_cabinet' ? 5 : 4;
      for (let i = 0; i < legCount; i++) {
        const ov = legOverrides[i];
        const h = (ov !== undefined && ov !== null && ov !== '') ? (parseFloat(ov) || legH) : legH;
        const legKey = `Nóżka regulowana H-${h}`;
        if (!hardwareList[legKey]) hardwareList[legKey] = { name: legKey, qty: 0, unit: 'szt.' };
        hardwareList[legKey].qty += 1;
      }
    }

    // Drążek garderobowy (zabudowa wnęki pod skosem, core/slopeNiche.js) + 2 wsporniki.
    if (mod.wardrobeRod) {
      const rodKey = `Drążek garderobowy L=${wardrobeRodLength(mod, board)} mm`;
      if (!hardwareList[rodKey]) hardwareList[rodKey] = { name: rodKey, qty: 0, unit: 'szt.' };
      hardwareList[rodKey].qty += 1;
      if (!hardwareList['Wspornik drążka']) hardwareList['Wspornik drążka'] = { name: 'Wspornik drążka', qty: 0, unit: 'szt.' };
      hardwareList['Wspornik drążka'].qty += 2;
    }

    // Zawieszki Camar 818 szafek wiszących (core/hanger.js).
    hangerHardware(mod, config).forEach((it) => {
      if (!hardwareList[it.name]) hardwareList[it.name] = { name: it.name, qty: 0, unit: it.unit };
      hardwareList[it.name].qty += it.qty;
    });

    const joinKey = `Złącze korpusowe (Kołek 8x30 + wkręt 4x50)`;
    // Faktyczna liczba zestawów z otworów korpusu (engine/cabinetDrillings.js - wieńce, trawersy,
    // półki stałe, mocowanie przegród; rozstaw wg engine/carcaseParts.js: jointSetPositions).
    // Każdy zestaw ma jeden wkręt, liczony raz - w formatce poziomej (czoło / lico) albo trawersie
    // pionowym. Szafka narożna: wkręty w czołach wieńców L (engine/cornerDrillings.js), pod skos:
    // wkręty w dnie, skośnej płycie i czołach półek stałych (engine/slopeDrillings.js).
    const corpusPanels = mod.type === "corner_cabinet" ? getCornerPanels(mod, config)
      : mod.type === "slope_cabinet" ? getSlopePanels(mod, config).panels
      : getCabinetPanels(mod, config);
    const horizontal = corpusPanels.filter((pn) => pn.kind === "poziom" || pn.kind === "polka" || pn.kind === "trawers-pion" || pn.kind === "poziom-L");
    const countKind = (kind) => horizontal.reduce((n, pn) => n + pn.holes.filter((h) => h.kind === kind).length, 0);
    // Skos łączony na Lamello (core/slopeCabinet.js: getSlopeJoin): jeden łącznik na rowek
    // w formatce poziomej (dno, skośna płyta, czoła półek stałych).
    const slopeJoin = mod.type === "slope_cabinet" ? getSlopeJoin(mod, config) : null;
    if (slopeJoin) {
      const lamKey = `Łącznik Lamello ${slopeJoin.lam.name}`;
      if (!hardwareList[lamKey]) hardwareList[lamKey] = { name: lamKey, qty: 0, unit: 'szt.' };
      hardwareList[lamKey].qty += countKind("lamello");
    } else {
      if (!hardwareList[joinKey]) hardwareList[joinKey] = { name: joinKey, qty: 0, unit: 'kpl.' };
      hardwareList[joinKey].qty += corpusPanels.length ? countKind("wkret") : 8;
    }

    // Okucia narożne (core/cornerFittings.js): wysuw szafki ślepej (wersja lewa/prawa
    // wg strony ślepej) albo karuzela szafki narożnej L.
    const blind = getBlindCorner(mod);
    const fitting = blind ? getCornerFitting(blind.fitting)
      : (mod.type === 'corner_cabinet' ? getCornerFitting(mod.cornerFitting) : null);
    if (fitting && fitting.kind === (blind ? 'blind' : 'corner')) {
      const fitKey = blind ? `${fitting.hwName} - strona ślepa ${blind.side === 'left' ? 'lewa' : 'prawa'}` : fitting.hwName;
      if (!hardwareList[fitKey]) hardwareList[fitKey] = { name: fitKey, qty: 0, unit: 'kpl.' };
      hardwareList[fitKey].qty += 1;
    }

    // Szafka pod skos: fronty z mod.elements przycięte skosem (core/slopeCabinet.js) -
    // szuflady liczą miejsce pod skosem, trójkąty to blendy bez okuć.
    if (mod.type === 'slope_cabinet') {
      getSlopeDrawerHardware(mod, config).forEach(hwKey => {
        if (!hardwareList[hwKey]) hardwareList[hwKey] = { name: hwKey, qty: 0, unit: 'kpl.' };
        hardwareList[hwKey].qty += 1;
      });
      // Drzwi pod skosem: zawiasy jak w zwykłej szafce (blendy ich nie mają).
      getSlopeFronts(mod, config).filter(fr => fr.type === 'drzwi').forEach(fr => {
        const side = fr.subtype === 'drzwi-lp' ? (String(fr.el.id).includes('-L-') ? 'left' : 'right') : (fr.el.openingSide || 'left');
        const hingeKey = `Zawias meblowy + prowadnik krzyżakowy (puszka 35mm)`;
        if (!hardwareList[hingeKey]) hardwareList[hingeKey] = { name: hingeKey, qty: 0, unit: 'kpl.' };
        hardwareList[hingeKey].qty += calculateHinges(fr.el, board, [], side).length;
      });
      return;
    }

    if (!mod.elements) return;

    const allFronts = mod.elements.filter(el => el.typ === 'front');
    const allObstacles = mod.elements.filter(el => el.typ === 'poziom' || el.subtype === 'szuflada-wewnetrzna');
    // Półka narożna (typ:'poziom-narozny', ui/cornerConfigModal.js) jest
    // wspólna dla OBU ramion (kształt L) - liczy się jako przeszkoda dla
    // zawiasów w każdym z nich, nie tylko w jednym.
    const cornerShelfObstacles = mod.elements.filter(el => el.typ === 'poziom-narozny');

    // Szafka narożna ma dwa NIEZALEŻNE ramiona (cornerArm 'A'/'B') - "góra
    // stosu" i przeszkody dla zawiasów muszą liczyć się OSOBNO w każdym z nich,
    // inaczej front najwyżej w jednym ramieniu mógłby przypadkiem "ukraść"
    // status najwyższego frontowi w drugim (albo dostać kolizję z półką z
    // sąsiedniego ramienia). Dla zwykłego modułu cornerArm jest zawsze
    // undefined -> jedna grupa '_', zachowanie identyczne jak wcześniej.
    const frontsByArm = {};
    allFronts.forEach(f => {
      const key = f.cornerArm || '_';
      (frontsByArm[key] = frontsByArm[key] || []).push(f);
    });

    Object.entries(frontsByArm).forEach(([armKey, fronts]) => {
      const obstacles = allObstacles.filter(o => (o.cornerArm || '_') === armKey).concat(cornerShelfObstacles);
      fronts.sort((a, b) => a.y - b.y);

      fronts.forEach((front) => {
        const isInternalDrawer = front.subtype === 'szuflada-wewnetrzna';

        if (front.subtype === 'szuflada' || isInternalDrawer) {
          // Szuflada szafki ślepej przycięta do zera nie istnieje (jak w liście formatek).
          if (blind && !(front.w >= 1)) return;
          // Ten sam dobór co lista formatek i 3D (core/drawerSpec.js): wnęka w świetle,
          // front wpuszczany / czoło szuflady wewnętrznej, ręczne NL i wariant.
          const spec = drawerSpec(mod, front, config);
          if (spec.comps) {
            const hwKey = drawerHardwareKey(spec.system, spec.comps);
            if (!hardwareList[hwKey]) hardwareList[hwKey] = { name: hwKey, qty: 0, unit: 'kpl.' };
            hardwareList[hwKey].qty += 1;
          }
        }
        else if (front.subtype.includes('drzwi')) {
          // Skrzydło szafki ślepej przycięte do zera nie istnieje - bez zawiasów.
          if (blind && !(front.w >= 1)) return;
          // Klapa do góry: podnośnik AVENTOS HK-XS + zawiasy bez sprężyny (core/liftFlap.js).
          if (isFlap(front)) {
            flapHardware(front, frontThickness(front, config, board)).forEach(it => {
              if (!hardwareList[it.name]) hardwareList[it.name] = { name: it.name, qty: 0, unit: it.unit };
              hardwareList[it.name].qty += it.qty;
            });
            return;
          }
          const side = front.subtype === 'drzwi-lp' ? (front.id.includes('-L-') ? 'left' : 'right') : (front.openingSide || 'left');
          const hinges = calculateHinges(front, board, obstacles, side);
          const hingeCount = hinges.length;

          // Front łamany szafki narożnej (mod.cornerFrontMode === 'bifold', wybór
          // w ui/cornerConfigModal.js): dwa skrzydła połączone zawiasem
          // uzupełniającym CLIP top 60° (Blum 79T8500), a skrzydło przy korpusie
          // wisi na zawiasie 155°/170°. Puszka zawiasu 60° siedzi w tym samym
          // skrzydle co puszka 155°/170° (katalog Blum, drzwi składane), więc obu
          // jest tyle samo, co zawiasów tego skrzydła; drugie skrzydło nie ma
          // własnych zawiasów przy korpusie.
          if (mod.type === 'corner_cabinet' && mod.cornerFrontMode === 'bifold' && front.cornerArm) {
            const primaryArm = mod.cornerFrontOverlap?.primaryArm || 'A';
            if (front.cornerArm === primaryArm) {
              const wideKey = `Zawias 155°/170° do drzwi składanych (skrzydło przy korpusie)`;
              const foldKey = `Zawias uzupełniający 60° do drzwi składanych (Blum 79T8500)`;
              [wideKey, foldKey].forEach(k => {
                if (!hardwareList[k]) hardwareList[k] = { name: k, qty: 0, unit: 'kpl.' };
                hardwareList[k].qty += hingeCount;
              });
              return;
            }
            const hasPartner = allFronts.some(o => o.cornerArm === primaryArm && (o.subtype || '').includes('drzwi') && o.y < front.y + front.h && o.y + o.h > front.y);
            if (hasPartner) return;
          }

          // Szafka ślepa: drzwi od strony narożnika wiszą na zawiasach równoległych
          // (listwa - nakładany, zaślepka - wpuszczany), patrz core/blindCorner.js.
          const bg = blind ? blindGeometry(mod, config) : null;
          const parallelName = bg && side === bg.side ? BLIND_MOUNTS[bg.mount].hwName : null;
          const hingeKey = parallelName || cornerHingeName(mod, front) || `Zawias meblowy + prowadnik krzyżakowy (puszka 35mm)`;
          if (!hardwareList[hingeKey]) hardwareList[hingeKey] = { name: hingeKey, qty: 0, unit: 'kpl.' };
          hardwareList[hingeKey].qty += hingeCount;
        }
      });
    });
  });

  // Czoła szuflad wewnętrznych MERIVOBOX: profile do docięcia, mocowania wg wysokości, relingi
  // (core/drawerAssembly.js - to samo zestawienie co dział Szuflady w hubie).
  innerFrontPurchases(collectDrawers(config), profileKerf(config)).items.forEach(it => {
    hardwareList[it.name] = { name: it.name, qty: it.qty, unit: it.unit };
  });

  // Okleina krawędziowa: wszystkie formatki dookoła (poza plecami HDF) - patrz
  // engine/edgeBanding.js. Ilość w metrach bieżących z zapasem (EDGE_BANDING_RESERVE).
  // Osobna pozycja na każdy dekor - obrzeże kupuje się w kolorze płyty.
  edgeBandingByDecor(calculateAllProjectParts(), state.project.edgeBanding, state.project).forEach(({ label, meters }) => {
    const edgeKey = `Okleina krawędziowa ${label} (mb, formatki dookoła + ${Math.round(EDGE_BANDING_RESERVE * 100)}% zapasu)`;
    hardwareList[edgeKey] = { name: edgeKey, qty: Math.ceil(meters * (1 + EDGE_BANDING_RESERVE) * 10) / 10, unit: 'mb' };
  });

  return Object.values(hardwareList);
}
