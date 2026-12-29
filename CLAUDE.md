# CLAUDE.md

Ten plik zawiera wskazówki dla Claude Code (claude.ai/code) do pracy z kodem w tym repozytorium.

## Czym jest ten projekt

„Generator Stolarski Next” — aplikacja przeglądarkowa do projektowania wielomodułowych zabudów
stolarskich (kuchnie, szafy) i generowania list formatek, list okuć oraz rysunków 2D z
wierceniami. Czyste moduły ES + Vite + Three.js. Firebase Firestore do przechowywania projektów
w chmurze. Funkcja serverless na Vercelu pośredniczy w wywołaniach Google Gemini przy imporcie
odręcznego szkicu do modułów.

**Język: wszystko po polsku, gdzie tylko się da** — komentarze w kodzie, teksty w interfejsie,
komunikaty commitów, prompt AI, dokumentacja (w tym ten plik) i odpowiedzi dla użytkownika.
Po angielsku zostają tylko identyfikatory w kodzie i nazwy z bibliotek/API.

## Praca z kontekstem (oszczędzanie limitu)

- Nie czytaj całych plików, gdy wystarczy fragment — najpierw Grep/Glob, potem Read z `offset`/`limit`.
- Nie wchodź do `node_modules`, `.venv`, `dist`, `build`, `coverage`, `.git` ani `package-lock.json`
  (część zablokowana w `.claude/settings.json`).
- Zmiana dotykająca więcej niż 2 plików: najpierw krótki plan i czekaj na akceptację.
- Ten sam błąd 3 razy → zatrzymaj się i zapytaj.
- Odpowiadaj krótko, pokazuj tylko zmienione fragmenty.
- Po drobnej zmianie: `npm run lint` albo konkretny test; pełny `npm run build` dopiero na koniec.
- Nie refaktoryzuj rzeczy, o które nie proszono.
- Szukanie „gdzie jest zdefiniowane/używane” zleć agentowi `szukacz` (`.claude/agents/szukacz.md`).

## Domena

Standardy konstrukcyjne i nazewnictwo formatek: `docs/standardy.md` — czytaj tylko
przy zadaniach o wymiarach, formatkach, obrzeżach, plecach lub frontach. Wymiary w mm.

## Polecenia

- `npm run dev` — serwer deweloperski Vite.
- `npm run build` — build produkcyjny do `dist/`.
- `npm run preview` — serwuje zbudowany `dist/`.
- `npm test` — Vitest w trybie watch. `npm run test:run` — pojedyncze uruchomienie (CI/pre-commit).
  Jeden plik: `npx vitest run src/core/drawerMath.test.js`. Jeden test: dodaj `-t "<nazwa>"`.

Testy leżą obok kodu jako `src/**/*.test.js` i pokrywają czystą logikę w `core/` i `engine/`
(plus kilka czystych helperów z `ui/`/`render/`); UI oparte na DOM i `viewer3d.js` nie mają
testów. Wspólne fixture'y: `src/test/fixtures.js`. Przy nowej funkcji obliczenia trafiają do
czystego modułu w `core/`/`engine/` z testem, a plik w `ui/` tylko je wyświetla — istniejący
kod trzyma się tego podziału.

`npm run lint` — ESLint (`eslint.config.js`), wyłącznie `js.configs.recommended` (bez reguł
stylu/formatowania) — łapie prawdziwe błędy (niezdefiniowane zmienne, puste bloki, zbędne
przypisania) bez przeformatowywania istniejącego kodu. Lint jest czysty i wszystkie reguły,
łącznie z `no-unused-vars` (nieużywane parametry i `catch (e)` są dozwolone), to błędy. CI (`.github/workflows/test.yml`) uruchamia
`npm run lint`, `npm run test:run` i `npm run build` przy każdym pushu / PR.

Endpoint `/api/gemini` działa tylko w środowisku serverless Vercela. Zwykłe `npm run dev` nie
serwuje `api/`, więc import szkicu AI lokalnie nie działa, chyba że uruchomisz `vercel dev` i
ustawisz `GEMINI_API_KEY`.

## Architektura

Jedna strona, bez routera, bez frameworka, bez reaktywnego store'a. `index.html` ładuje
`src/main.js`, który startuje w kolejności: `initLayout()` → `initPropertiesPanel()` →
`updateSidebar()` → `init3DViewer()`.

### Stan

`src/core/state.js` eksportuje jeden mutowalny obiekt `state`. Wszystko modyfikuje go
bezpośrednio.

- `state.project` — `materials`, `construction`, `front`, `room` (**domyślne** wartości dla
  całego projektu) plus `modules[]`.
- `state.activeModuleId`, `state.loadedProjectId`.
- Helpery modułów: `addModule`, `deleteModule`, `duplicateModule`, `getActiveModule`.

**Moduł** ma `dimensions {width,height,depth}`, `position {x,y,z}` (mm, bezwzględnie w
układzie pokoju), `backPanel`, `legs`, `front` (lokalne nadpisania) i `elements[]`.
`mod.front`, `mod.construction`, `mod.backPanel` zawsze rozkłada się **na** domyślne wartości
projektu (`{ ...state.project.front, ...mod.front }`) — scalaj, nigdy nie wybieraj jednej strony.

**Element** ma typ w polu `typ`:
- `'front'` z `subtype` `szuflada` | `szuflada-wewnetrzna` | `drzwi` | `drzwi-lp`. Ma
  `baseZone` (granice min/max X/Y, każda opcjonalnie powiązana z id innego elementu albo z
  krawędzią korpusu `cab-left|right|top|bottom`), `frontIndex` i napis `distribution`
  (`"1:1:1"`, `"3fr:100"` albo zwykła liczba).
- `'poziom'` — półka. `isStructural: true` = półka konstrukcyjna (stała); false = ruchoma.
- `'pion'` — przegroda pionowa.

### Solver układu

`src/core/layout.js` — `recalculateLayout(mod)` to silnik geometrii. Zamienia `baseZone` +
`distribution` + luzy/szczeliny + matematykę nakładania (nakładane vs wpuszczane) każdego
frontu na konkretne `el.x / el.y / el.w / el.h`. To jedyne źródło prawdy o pozycjach frontów —
silnik formatek czyta wyliczone `el.h/el.w`, nie liczy ich ponownie. Czysta funkcja na `state`,
bez Three.js. Fronty liczą się w kolejności powiązań (`elementsInBoundOrder`): front przypięty `bound*`
do innego frontu po nim, niezależnie od kolejności w `mod.elements`.

`update3D()` woła go dla każdego modułu przy renderowaniu. `calculateParts()`,
`calculateAllProjectParts()` i `calculateProjectHardware()` najpierw wołają
`recalculateAllLayouts()`, więc listy formatek są poprawne nawet bez wcześniejszego renderu
(wcześniej nie były — przy starcie `initPropertiesPanel()` rusza przed `init3DViewer()`).

### Silnik formatek

`src/engine/cabinet.js`:
- `calculateParts()` — aktywny moduł: `{ parts, mountingData }` (mountingData zasila rysunki
  2D z wierceniami).
- `calculateAllProjectParts()` — cały projekt, zagregowana lista formatek, w tym scalone
  odcinki cokołu przez sąsiednie szafki dolne. Odcinek dłuższy niż arkusz (`project.cutPlan`,
  dłuższy bok minus obrzeże) dzieli `engine/plinthSplit.js` na „część i/n” łączone na stykach
  szafek (najmniej części, potem najrówniejsze). Render 3D rysuje cokół osobno pod każdą szafką.
  Biegi składa `engine/plinthRuns.js` (`buildPlinthRuns`, czyste, z testami) i domyka wewnętrzne narożniki
  (`closePlinthCorners`: bieg wzdłuż X przechodzi do zewnętrznej krawędzi listwy prostopadłej, ten zaczyna się na
  jego licu, gdy końce są ≤ `CORNER_REACH`); dołożone kawałki (`cornerFills`) dorysowuje `update3D()`. Bok dokładany
  stojący na cokole (spód = wysokość nóżek) nie przerywa cokołu (`bridgeRaisedSidePanels`); bok do podłogi przerywa.

Obok, w `src/engine/`: `carcaseParts.js` (formatki i wiercenia korpusu prostokątnego; `jointSetPositions` —
jedyne miejsce rozmieszczenia zestawów kołek + wkręt dla wieńców, półek stałych i przegród: skrajne 37 mm od przodu
i tyłu, środkowe gdy odstęp > `construction.jointSpacing` (domyślnie 250 mm), w rastrze 32 mm; z niego korzystają
rysunek boku 2D, instrukcje montażu i lista okuć, która liczy faktyczne zestawy zamiast ryczałtu;
`construction.bottomSetback` = wieniec dolny cofnięty od przodu, np. szufladki biurka z chwytem od spodu —
`bottomSetbackOf`/`bottomJointSets`, uwzględniane też w 3D i instrukcjach; plecy wpuszczane mogą być cofnięte od tyłu
boków o `backPanel.insetOffset` — szczelina do ściany, `corpusInnerDepth` odejmuje ją od głębokości wieńców; `legs.sidesToFloor`
(`sideFloorExt`) — bok szafki na nóżkach do podłogi: dłuższy o nóżki w formatkach, wierceniach i 3D, cokół krótszy o płytę),
`cornerParts.js` (wszystko o szafce narożnej, też dla rysunków 2D i 3D), `hardware.js`
(`calculateProjectHardware()` — okucia: nóżki, złącza, komplety szuflad, zawiasy, okleina) i
`cost.js` (`calculateProjectCost()` — kosztorys). Zależności idą w jedną stronę: `hardware`/`cost`
czytają wynik `cabinet.js`, a `cabinet.js` korzysta z `carcaseParts`/`cornerParts`.

Formatki są deduplikowane/sumowane po kluczu `category_name_length_width`.

### Matematyka dziedzinowa (`src/core/`)

- `drawerSystems.js` — **jedyny** katalog danych systemów szuflad (Blum antaro / tandembox /
  merivobox / legrabox, GTV Axis, Blum TANDEM 560F): potrącenia wymiarów, warianty wysokości, offsety montażowe.
  Nigdy nie duplikuj tych danych gdzie indziej; komentarze w pliku opisują błędy, które
  wcześniej z tego wynikły. Blum MOVENTO (`movento_katalog` / `movento_forum`) to
  skrzynka drewniana (`woodenBox: true`): bez wariantów, wysokość boku wpisywana przy
  szufladzie (`front.drawerSideHeight`), tak samo Blum TANDEM 560F (`tandem_560f`, bok 17-19 mm,
  SKW = LW − 49, nazwa prowadnic z `runnerName`), formatki 2 boki + dno między bokami + tył +
  czoło wewn. (`getDrawerComponents` zwraca wtedy też `sides`/`innerFront`); na liście formatek
  tył i czoło wewn. to jedna formatka „Tył/Przód szuflady …” × 2 (ten sam wymiar). Nazwy formatek
  szuflad nie zawierają szerokości szafki, żeby jednakowe formatki z różnych szafek się sumowały. Czoło szuflady
  wewnętrznej MERIVOBOX to gotowy element Blum z listy okuć — bez formatki (`innerFrontIsSystem` w
  `engine/cabinet.js`, wg `innerFrontSpec`); każdy inny system (GTV, antaro, TANDEMBOX, LEGRABOX, skrzynki drewniane)
  ma formatkę „Front szuflady wewn.”. Wiercenie
  prowadnic MOVENTO wg karty Blum: wkręty 38 mm nad wieńcem/półką pod szufladą
  (`calculateDrawerHoles(..., nl, zoneBottom)`), w poziomie `moventoRunnerHoles(system, nl)`.
- `drawerMath.js` — dobór długości nominalnej, dobór wariantu wysokości do dostępnego miejsca,
  wymiary elementów szuflady, pozycje wierceń `calculateDrawerHoles()` (luzy frontu podawaj
  scalone z szafką — ostatni parametr).
- `drawerSpec.js` — `drawerSpec(mod, el, project)`: **jedyne** miejsce parametrów szuflady
  zwykłej szafki (system, wnęka w świetle z `baseZone` — kolumna za przegrodą jest węższa,
  wysokość wnęki, głębokość i NL z frontem wpuszczanym / czołem szuflady wewn. / `forceNL`,
  składniki skrzynki). Korzystają z niego lista formatek, lista okuć, obrys skrzynki
  (`drawerBoxes.js`) i 3D — nie licz tego ponownie gdzie indziej.
- `autoClearance.js` — luzy frontów. `frontClearance(mod, project)` to **jedyne** miejsce scalania luzów zwykłej
  szafki (layout, formatki, 3D, szafka ślepa) — nie pisz `{ ...project.front.clearance, ...mod.front.clearance }`.
  `mod.front.clearanceAuto` (nowe szafki z `createModuleObject`; tylko fronty nakładane, nie narożna/skos) = luzy z
  sąsiadów (`computeAutoClearance`, geometrycznie): boki 1,5 / blenda i bok dokładany 3 / zmywarka 0,5; góra: szafka
  wyżej i blenda 3, blat i sufit 5, pusto 1,5; dół: cokół w licu (`plinthOffset < 0`) 3, panel poziomy pod szafką
  −(grubość + 12), inaczej 0; sąsiednia szafka wysunięta przed korpus ≥ 10 mm (otwarta, w licu frontów) = jak blenda, 3; szafka nad / pod otwartą w tej samej linii boku ma tam 0, a sąsiad obok 3. W `recalculateLayout` luz liczy się dla wnęki każdego frontu osobno (`frontClearance(mod, project, zone)`). Luz wpisany w `mod.front.clearance` ma pierwszeństwo. Stałe w
  `project.front.autoClearance` (bez UI). Front zmywarki węższy o 2 × `dishwasherSideClearance` (2,5).
- `frontRounding.js` — `frontRoundingHints(mod, th)`: fronty z ułamkiem mm i o ile zmienić luz na zewnętrznej
  krawędzi (para drzwi / kolumna równych szuflad dzieli zmianę); podpowiedź pod luzami w sekcji Front.
- `backPanel.js` — `resolveBackPanel(mod, project)` (domyślne ustawienia pleców = te z
  formularza) i `corpusInnerDepth(...)` (głębokość wieńców); nie pisz własnych fallbacków
  `mod.backPanel || {...}`.
- `autoClearance.js` — luzy frontów „Auto” z sąsiadów (`frontClearance` — jedyne miejsce scalania luzów). Front z
  ułamkiem mm jest zaokrąglany w dół, a reszta trafia do krawędzi bez sąsiedniego frontu (`roundToFullMm`,
  `ROUND_RANK`); `layout.js` podaje rozmiar frontu przed luzami (`zone.span`) i podzielnik (`wDiv` dwoje drzwi,
  `hDiv` szuflady), żeby skrzydła i szuflady wyszły równe; bez krawędzi na resztę - środkowa szczelina drzwi / dolne
  szuflady +1 mm. Panel czyta luzy faktycznie użyte przez layout (`applied`).
- `hingeMath.js` — `calculateHinges()`: liczba zawiasów + pozycje Y puszek z omijaniem kolizji
  z półkami/przeszkodami (pętla przesuwania naprzemiennie o 1 mm). `cabinet.js` dodatkowo
  wylicza „globalne” zawiasy między modułami (nachodzenie odcisków z obrotem + ten sam obrót),
  żeby drzwi przechodzące przez kilka postawionych na sobie korpusów dostały zawiasy z
  sąsiednich modułów; przeszkody z szafek postawionych na sobie daje `stackedHingeObstacles`
  (wspólne dla rysunku wierceń i 3D).
- `shelfMath.js` — wiercenia półek w Systemie 32 i `autoDistributeShelves()`.

### Renderowanie

- `src/render/viewer3d.js` (~1600 linii) — scena Three.js, OrbitControls, przeciąganie modułów
  z przyciąganiem co 40 mm, edycja kliknięciem / menu kontekstowym, przełączniki widoczności
  (osobno: fronty, boki dokładane, blendy, blaty — „Ukryj fronty” chowa tylko fronty szafek), „tryb wyrównywania”. Właściciel sceny i `update3D()`. Render na żądanie
  (`requestRender`, zdarzenia tylko z płótna), rozmiar z `ResizeObserver` na kontenerze; przy
  schowanym widoku 3D (Wnętrze 2D) `update3D()` tylko ustawia `sceneDirty`, a scenę dobudowuje
  ponowne pokazanie. Po przebudowie `update3D()` przelicza `matrixWorld` (raycast tuż po
  przebudowie). Kliknięcie bez ruchu nie przebudowuje sceny drugi raz (`dragMoved`). Wydzielone z niego:
  - `meshBuilders.js` — materiały i budowanie brył (`addBox`, `addHole`, `addHardware`,
    `createLabelSprite`, `disposeObject`); trzyma flagę x-ray (`isXrayMode` / `setXrayMode`).
    Aktywna szafka (`isActiveModule` w `addBox`) ma płyty podbarwione na niebiesko i mocne krawędzie, reszta
    zaznaczenia jasne krawędzie. Geometrie płyt/otworów, okucia i etykiety są współdzielone z cache (`userData.shared` —
    `disposeObject` ich nie zwalnia); nie modyfikuj geometrii siatki po `addBox`.
  - Przycisk „Tylko ta szafka” (`core/isolation.js`, czyste, z testami): `update3D()` usuwa ze sceny resztę elementów i
    chowa pokój, bez przeciągania / strzałek / R; widok nie zapisuje się w projekcie.
  - `cornerCabinet3d.js` — `renderCornerCabinet(mod, isActive, th, parentGroup)`.
  - `measureTool.js` — miarka; scenę/kamerę/raycaster dostaje raz przez `initMeasureTool()`.
  - `dimensions3d.js` — przycisk „Wymiary”: rysuje odcinki z czystego `core/dimensions3d.js` (`computeDimensions`:
    łańcuchy szerokości wzdłuż ścian — rząd stojący i wiszący osobno, wymiar całkowity, wysokości przy końcu
    ściany — oraz wymiary i odstępy zaznaczonej szafki); przebudowa w `update3D()` (`rebuildDimensions`).
  - Przyciąganie i kolizje przy przeciąganiu szafek są w `core/moduleDrag.js` (czyste, z
    testami): `snapModulePosition` wybiera kandydata wg rangi (`SNAP_WEIGHT`: styk > ściana / szczelina od ściany
    `getWallGap` > lico frontów, też prostopadłego ciągu > krawędzie równo), liczy krawędzie całego zaznaczenia
    (`opts.selection`) i zwraca `guides` — co złapało; przeciągana szafka zatrzymuje się na sąsiadach
    (`sweepSelection`), sąsiedzi nigdy nie są odpychani. Próg przyciągania zależy od zoomu (`dragSnapDist`, ok. 12 px,
    najwyżej 40 mm), Ctrl = bez przyciągania, Shift blokuje jedną oś, Esc cofa ruch. Linie pomocnicze i odstępy
    (`dragGaps`) rysuje `render/snapGuides.js` tylko w trakcie ruchu.
  - Ruch bez przeciągania: `core/alignCommands.js` (czyste, z testami) — `moveSelection` (strzałki 1 / 10 mm w
    `main.js`, kierunek wg kamery z `getScreenMoveDirs`), `setSelectionGap`, `pushSelection`, `alignSelection`,
    `packSelection`; strony left/right/back/front względem obrotu szafki (`worldDir`). Karta „Odstępy i wyrównanie”
    pod polami pozycji: `ui/moveTools.js` (`mountMoveTools`); pilot: `gsn.align` / `push` / `pack`.
  - `cameraViews.js` — szybkie widoki kamery (`setCameraView`: przód / góra / lewa / prawa / 3D / zaznaczone).
- `src/render/viewer2d.js` — `generateSidePanelSVG(height, depth, mountingData)` buduje
  rysunek techniczny SVG boku z wierceniami (`opts.wholeGroup` = cała grupa, inaczej tylko szafki nad/pod; wieńce i półki
  stałe klikalne - rzut z góry z otworów `getCabinetPanels`, jak instrukcja montażu; okno `ui/technicalDrawing.js` z numerem
  mebla M1… na nagłówku i kartkach). Rysunki szafki narożnej (formatki w kształcie
  L, boki, fronty, wykrój) są w `cornerDrawing2d.js`. Kolory i fonty rysunków 2D (też
  `wallElevations.js`) biorą się z `drawingPalette.js` (`C.slate600`, `FONT`) — SVG są
  samodzielne (osobne okno, druk), więc nie używają tokenów CSS, ale nie wpisuj w nich hexów.

### Panele UI (`src/ui/`)

Wszystkie panele renderują się przez przypisanie szablonów tekstowych do `innerHTML`.

- `layout.js` — statyczny szkielet 3 kolumn: `.sidebar-left`, `.center-panel #editor-3d-container`,
  `.sidebar-right`.
- `sidebar.js` — lewy panel: przyklejona góra z menu „Dodaj” (szafki / AGD / panele) i „Narzędzia”
  oraz wyszukiwarką, pod nią jedna lista elementów projektu pogrupowana po meblach (czyste
  `core/sidebarTree.js` na `furnitureGroups`; zwijane grupy, numery M1…, „Bez grupy”,
  nazwy w gałęzi bez nazwy mebla - `shortName`; po najechaniu panel poszerza się nad widok 3D - `ui/panelHover.js`, wspólne z prawym panelem). Okna
  wynikowe, które kiedyś w nim siedziały, mają własne pliki: `csvEditor.js` (eksport CSV),
  `kosztorysModal.js`, `hardwareList.js` (wydruk listy zakupów), `technicalDrawing.js` (okno
  rysunku 2D z wierceniami + wydruk pojedynczej formatki na A4).
- `properties.js` — prawy panel: formularze właściwości modułu i globalnych.
  Pola zapisują do szafek z `getSelectedMods()` = `editTargets` (`core/groupSelection.js`): kliknięta szafka, a kilka
  naraz tylko po dobraniu Shift/Ctrl (grupa zaznaczona samym kliknięciem się nie liczy).
  `updateAll = () => { update3D(); updateSidebar(); }` to standardowe odświeżenie „coś się
  zmieniło”; pola tekstowe mają debounce 50 ms. Boki dokładane i blendy mają własny panel w
  `sidePanelProperties.js`, szafka narożna w `cornerProperties.js`, skos w `slopeProperties.js`
  (`initPropertiesPanel()` wybiera właściwy). Wszystkie składają panel z tych samych klocków
  `ui/propertiesShell.js` (przyklejony nagłówek z nazwą, zwijane sekcje ze wspólnym stanem
  otwarcia, blok pozycja + obrót z `bindModulePosition`) — nowy rodzaj szafki też ma z nich
  korzystać. Zmiana szerokości szafki odsuwa tylko szafki z tego samego rzędu (`shiftRowAfterResize` w `core/layout.js`: ten sam obrót, nachodzenie w poprzek i w pionie). Usuwanie jest tylko na liście w lewym panelu, nie w prawym. Karty „Szuflady —
  ustawienia ręczne” (wariant/wysokość boku, NL, wymiary frontu, szuflada wewnętrzna) są w
  `ui/drawerSettings.js`, wspólne dla zwykłej szafki i skosu (skos podaje własne `sideInfo`
  ze skrzynki liczonej pod skosem; `core/slopeCabinet.js` honoruje `forceVariant`/`forceNL`).
  Na górze prawego panelu zwijana karta „Informacje o szafce” (`ui/moduleInfoPanel.js`) —
  dane liczy czyste `core/moduleInfo.js` (`getModuleSummary`: wymiary korpusu/wnętrza, drzwi
  z zawiasami, szuflady z frontem i skrzynką, półki).

**Podział szafki na korpusy**: `core/splitModule.js` (czyste, z testami) — `listSplitPoints` (półki / przegrody na całe
wnętrze), `splitModule` / `applySplit` rozcinają szafkę na dzielniku: wnętrze przechodzi na swoją stronę (drugi korpus
przesunięty o grubość płyty i dopasowany `refitInterior`, łączny wymiar zostaje; cięcie poziome — górny korpus bez nóżek,
pionowe — tylko obrót 0°). Fronty obejmujące cięcie: `both` (własny front w każdym) / `first` / `second` (zostaje w jednym i
zasłania oba przez ujemne `baseZone.offsetTop|Bottom|Left|Right`; `offsetLeft/Right` czyta `layout.js`). UI:
`ui/splitModuleModal.js` (przycisk w sekcji Wymiary), pilot: `gsn.splitPoints` / `gsn.splitCabinet`.

**Pilot dla Claude'a**: `window.gsn` (`ui/assistantBridge.js`, logika w czystym `core/assistantApi.js` z testami) —
nazwane polecenia do zmian w projekcie z przeglądarki (spis szafek, wnęki po ścieżkach a/b z `zoneTree`, półki,
przegrody, fronty, `set` przez głębokie scalenie, kontrola, otwórz/zapisz z chmury), każde przez standardowe
odświeżenie. Lista: `gsn.help()`; instrukcja w lokalnym skillu `.claude/skills/pilot-aplikacji` (poza gitem).
Prośbę o zmianę konkretnego projektu realizuj przez pilota; brakujące polecenie dopisz tam z testem.

**Instrukcja obsługi**: przycisk „Pomoc” na górnym pasku i klawisz F1 (`ui/helpModal.js`); treść rozdziałów
w `ui/helpContent.js`. Przy zmianie nazwy przycisku/sekcji albo nowej funkcji zaktualizuj właściwy rozdział —
`helpContent.test.js` pilnuje, żeby nazwy sekcji huba i prawego panelu zgadzały się z instrukcją.

### Konwencje UI (spójny interfejs)

- Jeden zestaw fontów i skala typografii (`--font`, `--fs-*`) oraz jeden zestaw tokenów w
  `src/styles/global.css`; nie dodawaj w plikach własnego `font-family`, kolorów hex ani stylów
  przycisków inline — używaj wspólnych klas.
- **Przyciski**: `.btn` (drugorzędny), `.btn-primary` (jedna główna akcja na widok), `.btn-danger`,
  `.btn-sm`, `.icon-btn`.
- **Okna dialogowe**: zawsze `openModal()` z `src/utils/modal.js` (klasy `.modal-*`; Esc /
  kliknięcie w tło zamyka najwyższe). `showCustomDialog` (core/storage.js) i `showAlert`
  (utils/modal.js, zamiast natywnego `alert()`) są na nim zbudowane. Nie buduj nakładek ręcznie.
- **Listy**: `.list-item` (panele boczne), `.list-row` (w oknach); **pola**: `.field` + `.input`;
  **komunikaty**: `.notice-*`, `.badge-*`, `.empty-note`; tabele: `.hub-table` / `.cost-table`.
- **Jedno wejście na funkcję**: listy formatek, rysunki wierceń, lista zakupów, plan
  rozkroju/etykiety, kosztorys i kontrola projektu są tylko w hubie „Produkcja i raporty”
  (`ui/productionHub.js`). Lewy panel to wyłącznie menu Dodaj / Narzędzia i lista elementów projektu — nie
  dodawaj tam z powrotem zdublowanych list ani przycisku huba (otwierają go zakładki Produkcja / Wycena).

### Przepływ aktualizacji

Zmodyfikuj `state` → wywołaj `update3D()` i `updateSidebar()` → wywołaj też
`initPropertiesPanel()`, jeśli zmieniła się struktura formularza (a nie tylko wartości).
Przeciąganie w 3D samo woła te odświeżenia po puszczeniu myszy (`render/viewer3d.js`).

**Cofnij/ponów** (`core/history.js`) korzysta z tego przepływu: `update3D()` / `updateSidebar()` /
`initPropertiesPanel()` wołają `scheduleCheckpoint()`, który z debounce'em robi migawkę JSON
`state.project` + `activeModuleId`. Zmiana, która pomija standardowe odświeżenia, jest więc
niewidoczna dla cofania — nie omijaj ich.

**Edytor wnętrza**: `ui/interiorEditor.js` (widok 2D od frontu, dzielenie/obsadzanie/usuwanie
wnęk, przeciąganie dzielników) działa na `core/zoneTree.js`, który odtwarza `mod.elements` jako
drzewo BSP. Zakłada, że każdy `poziom`/`pion` w pełni rozpina swoją wnękę — nowy kod tworzący
półki/przegrody musi zachować to założenie, inaczej odtwarzanie drzewa się psuje.

**Geometria pokoju**: moduły mają `mod.rotation` (wielokrotności 90°; mówi, do której ściany
zwrócony jest tył — 0 tylna z=0, 90 prawa, 180 przednia, 270 lewa). `core/walls.js` rzutuje
szafki na ściany (czysta logika; rysuje `render/wallElevations.js`), `core/worktops.js` wylicza
z tych rzutów odcinki blatów i łączenia w narożnikach. Szafki narożne
(`type: 'corner_cabinet'`, dwa ramiona, `ui/cornerConfigModal.js`) mają geometrię ramion
liczoną w `core/layout.js` (`getCornerArmRect`, `getCornerDepths`), a fronty używają
tokenów powiązań `corner-A-*`/`corner-B-*`.

**Szafka pod skos** (`type: 'slope_cabinet'`): `core/slopeCabinet.js` (czyste, z testami) + `render/slopeCabinet3d.js`
+ `ui/slopeProperties.js`. Wnętrze to zwykłe `mod.elements`, a skos dopiero przycina wynik `recalculateLayout`.
`engine/cabinet.js` i `hardware.js` dla skosu NIE idą przez zwykłe `getInteriorParts`/`getFrontsAndDrawers`.
Łączenie korpusu skosu: `mod.slopeJoin` (kołek + wkręt albo Lamello Tenso/Clamex P — `getSlopeJoin`, dane łączników w
`core/lamello.js`, wspólne ze skrzynkami szuflad).

**Zabudowa wnęki pod skosem** (rząd szafek pod skosem poddasza): `core/slopeNiche.js` (czyste, z testami) —
`ceilingAt` (skos liniowy do `slopeRun`, dalej płaski sufit), `nicheModuleSlots` (`niche.shape`: `'skos'` —
szafka pod rosnącym skosem to `slope_cabinet` trapez, niski bok = sufit nad lewą krawędzią − luz, wysoki = nad prawą;
wszystkie szafki zabudowy na nóżkach z cokołem — nóżki/cokół rysuje wspólne `addLegsAndPlinth` z `meshBuilders.js`, a
cokół `slope_cabinet` liczy się w biegu cokołu w `calculateAllProjectParts`; szafka z siedziskiem i pod płaskim sufitem prostokątna; `'prostokat'` — schodki, wysokość = najniższy sufit
nad szafką − luz), `buildSlopeNicheModules` (wnętrze
przez `zoneTree`: półki stałe + `assignFront`/`addEvenShelves`; `mod.wardrobeRod` → drążek na liście okuć),
`applySlopeNiche` (zastępuje szafki z polem `slopeNiche`, ustawienia w `project.slopeNiche`, siedzisko = blat
projektu). Edycja listy szafek/sekcji w oknie: `addNicheModule`, `newNicheSection`, `moveInList`. Widok z przodu `render/slopeNicheDrawing.js`, okno `ui/slopeNicheModal.js` (Narzędzia).

**Dział Szuflady** (hub, sekcja `skrzynki`): `core/drawerAssembly.js` (czyste, z testami) — `collectDrawers` (wszystkie
szuflady zwykłych szafek przez `drawerSpec`: system, wariant, NL, LW, front, dno/tył), `innerFrontSpec` (czoło szuflady
wewn. MERIVOBOX = profil ZV4.1042M docinany na LW − 126 + mocowanie ZI4 wg wysokości, przy E reling ZR4.1059U na LW − 111),
`packCuts` (ile profili 1042 kupić), `innerFrontPurchases` (też na liście okuć w `hardware.js`); UI `ui/drawersSection.js`
(tabela + karta składania do druku), pod nim skrzynki drewniane MOVENTO.
**Skrzynki szuflad (MOVENTO)**: `core/drawerBoxBuild.js` (czyste, z testami) zbiera skrzynki drewniane z całego
projektu (`getDrawerBoxInfo` z `core/drawerBoxes.js`, skos przez `getSlopeFronts`), scala identyczne i liczy otwory
łączników wg `project.drawerBox`; rysunki `render/drawerBoxDrawing2d.js`, okno `ui/drawerBoxDrawings.js`.

**Arkusze nawierceń mebli**: `engine/drillSheets.js` (czyste, z testami) — formatki z otworami z `getCabinetPanels` + drzwi z puszkami
(`mountingData` zawiasów), nazwa z listy formatek (dopasowanie po wymiarze), jednakowe (wymiar + otwory) w meblu scalone z liczbą
sztuk; wydruk `ui/drillSheetsPrint.js` (przycisk w hubie → Rysunki 2D), rysunki `verticalPanelSVG`/`horizontalPanelSVG`.

**Instrukcje montażu szafek**: `engine/cabinetDrillings.js` (czyste, z testami) + `render/cabinetDrawing2d.js` +
okno `ui/cabinetInstructions.js`; dane z `calculateModuleParts(mod)` (to samo co `calculateParts()` dla dowolnej
szafki). Wspólne klocki rysunków w `render/workshopDrawing.js`. Szafka narożna: `engine/cornerDrillings.js`
(boki ramion, listwa, wieńce/półki L z otworami z `cornerParts.js`) + `render/cornerInstructions2d.js`. Skos:
`engine/slopeDrillings.js` (otwory z `getSlopeDrillings`) + `render/slopeInstructions2d.js`.

**Stół RC System**: `core/rcSystem.js` (czyste, z testami), ustawienia `project.rcSystem`. Model listwy z pomiarów w
warsztacie (pin n = 16·n mm od zera listwy, pin Ø5, od pinu do wiertła 37 mm, między zerami 667 mm, maks. formatka 650 mm);
`rcRearScrew` / `rcMidGrid` przesuwają tylny i środkowe zestawy łączników w `jointSetsFor` (`carcaseParts.js`) — wszędzie:
rysunek 2D, instrukcje, okucia. Szczegóły w docs/szczegoly-funkcji.md.

**Plan rozkroju**: `engine/nesting.js` — „półkowe” układanie formatek na arkuszach z cięciami na
wylot (sprawdza kilka orientacji, wybiera najmniej arkuszy), wyświetlane przez
`ui/cutPlanModal.js`.

**Eksport FC2**: `engine/fc2Export.js` (czysta, z testami) — plik importu FC2 (bez nagłówka, `;`, 12 kolumn: symbol
materiału, dł., szer., ilość, opis ≤ 50 znaków bez polskich liter, okleina L/P/G/D, 2× CNC, pogrubienie). Dłuższe krawędzie =
góra/dół. Symbole w `project.fc2Export` (kategoria, fronty po `Front:<materialId>`); przycisk „Zapisz plik FC2” w
`ui/csvEditor.js`. Okno listy formatek łączy jednakowe formatki z różnych mebli (opis „M1+M2 Bok”; przełącznik `project.partsSelection.merge`, po wyłączeniu sumuje w obrębie mebla) (`core/furnitureGroups.js`: mebel = szafki ze
wspólnym `groupId` + boki o tym samym przedrostku nazwy, nazwa = wspólny przedrostek nazw, np. „S.6.2”; `furnitureKey`
nadaje `collectProjectParts`; grupy z blendami/bokami: zaznaczenie Shift/Ctrl `state.selectedModules` + `state.selectedSidePanels`, logika `core/groupSelection.js` (Shift/Ctrl + klik w szafkę z grupy aktywnej szafki dobiera ją do wspólnej edycji: `state.editPicks`, `activePicks`, `editTargets`), przyciski `ui/groupButtons.js`, nazwy grup w `project.groups` [{id, name}]), opis w FC2/SAS = `fc2Description(numer, nazwa, nazwaMebla)` — numer „M1…” z `furnitureCodes`, legenda `furnitureLegend` nad tabelą Menedżera formatek, wybór grup do zestawienia (grupy + „Bez grupy” + „Elementy zbiorcze”, `filterByChoice`, odznaczone w `project.partsSelection.excluded`) wspólny dla Menedżera formatek i planu rozkroju — `ui/furnitureFilter.js`.

**Zamówienie CECH (PDF)**: `engine/cechOrder.js` (czyste, z testami: pliki wg grubości, po 100 pozycji, kod dekoru, kratki
okleiny) + `engine/cechPdf.js` (pdf-lib wpisuje w `public/cech-formularz.pdf`, współrzędne z formularza — przy nowej wersji
formularza zmierz je od nowa) + `ui/cechOrderModal.js` (przycisk w `ui/csvEditor.js`; obrzeże w `project.cechOrder`, dane firmy w
localStorage).

**DXF frontów na CNC**: `engine/frontsDxf.js` (czysta, z testami) — formatki kategorii „Front” ułożone przez
`nestPartsFree` (MaxRects), osobno dla każdego materiału frontu, zapis DXF R12; karta `ui/frontsDxfPanel.js`.

Szczegóły (stałe z kart producentów i pomiarów z warsztatu, wymiarowanie rysunków, łączniki Lamello, kalibracja
stołu RC, obrysy frontów skosu): **[docs/szczegoly-funkcji.md](docs/szczegoly-funkcji.md)** — przeczytaj przed
zmianą tych funkcji.

### Zapis danych

`src/core/storage.js` — Firebase Firestore, kolekcja `projects`, id dokumentu = nazwa projektu.
`saveProjectToCloud` / `loadProjectFromCloud` / `deleteProjectFromCloud` /
`getSavedProjectsList`. Eksportuje też `showCustomDialog(type, title, msg, ...)` — okno oparte
na promise, używane zamiast natywnych `confirm` / `prompt`. Okno „Wczytaj projekt” (`ui/loadProjectModal.js`):
zakładki statusu `state.project.status` (robocze / do wyceny / zakończone — `core/projectStatus.js`, czyste, z testami),
wyszukiwarka, sortowanie po `savedAt` (stawiane przy zapisie ręcznym i autozapisie, pomijane w porównaniu wersji);
lista z `getSavedProjectsMeta`, zmiana statusu `setProjectStatus`. Konfiguracja Firebase web jest
w kodzie (z założenia jest publiczna).

`applyProjectData(data, projectId)` to jedyne przejście, przez które musi przejść każdy wczytany
projekt (z chmury, przywrócenie z historii wersji, przywrócenie lokalnej kopii), zanim stanie
się `state.project`. Najpierw waliduje `data` przez `core/projectSchema.js` (Zod, tylko
sprawdzenia struktury — `modules` jest tablicą, każdy moduł ma `id`/`type`/`dimensions`/tablicę
`elements`, reszta przechodzi bez zmian) i zwraca `false` bez ruszania `state.project`, jeśli
dane są uszkodzone, zamiast psuć działającą aplikację w połowie zastosowanymi śmieciami.
Wywołujący muszą sprawdzać zwracaną wartość.

**Pokój w kształcie L**: `room.notch = { corner, width, depth }` (wcięcie w jednym narożniku, poza pokojem) —
`core/roomShape.js` (czyste, z testami): `roomPolygon`, `roomWalls` (ściany 3D w `viewer3d.js`), `boxInNotch`
(kontrola projektu), miniplan rzutów. Pola w oknie pokoju. Rzuty ścian i rozmieszczanie dalej znają 4 ściany zewnętrzne.

**Otwory (okna/drzwi/przeszkody)**: `project.openings[]` (na najwyższym poziomie, NIE w `room`,
bo okno pokoju podmienia `project.room` w całości) — `core/openings.js` (ściana + `u` od lewego
końca ściany patrząc z wnętrza pokoju, szerokość, wysokość, parapet). Edytowane w oknie pokoju
(`ui/roomPanel.js`), rysowane w 3D (`viewer3d.js` rebuildRoomGeometry, przyciemniane razem ze
ścianą) i w rzutach ścian (`wallElevations.js`), sprawdzane względem szafek w `core/validate.js`.

**Blendy** to samodzielne elementy jak „boki dokładane”: wpisy w `project.sidePanels` z
`kind: 'blenda'` (`addBlenda` w `core/state.js`; `dimensions` = widoczna szerokość × wysokość ×
całkowita głębokość, `flange` = która krawędź listwy frontowej ma kołnierz montażowy). Używają
kodu przeciągania/przyciągania/listy/właściwości boków dokładanych i dają dwie formatki
(listwa frontowa, montaż wewnętrzny). Stare `mod.fillers` na module jest migrowane przez
`migrateLegacyFillers` (wołane z `ensureSidePanelsDefaults`: przy starcie, wczytaniu projektu,
cofaniu i wstawieniu szablonu z biblioteki) i usuwane — reszta kodu nie czyta już `mod.fillers`.
Nowa droga wprowadzania modułów do projektu musi też przejść przez `ensureSidePanelsDefaults`.
**Panel poziomy** (`kind: 'poziomy'`, `addHorizontalPanel`) to też wpis w `project.sidePanels`: płyta leżąca poza
szafkami (półka/wieniec w niszy), `dimensions.width` = długość X, `height` = grubość, `depth` = Z, `position.y` = spód;
formatka kategorii Korpus z `defaultEdges` (okleina tylko z przodu), pilot: `gsn.panel("poziomy", {...})`; bez dekoru, z
`materialId` z cennika frontów (np. lakierowany panel pod szafkami) — formatka „Front” w tym materiale (`horizontalPanelType`).
**Zmywarka do zabudowy** (`kind: 'zmywarka'`, 450 / 600, przyciski pod listą szafek, `addDishwasher`) to też wpis w
`project.sidePanels`, bez korpusu: `core/dishwasher.js` (czyste, z testami) — wymiary, nóżki, dekor i front z zaznaczonej szafki
dolnej (staje za nią), `dishwasherGeometry` (front z luzami jak fronty szafek, wieniec nad zmywarką `topBoard` w `decor`),
`getDishwasherParts`, `dishwasherPlinthModule` (cokół idzie przez zmywarkę w biegu cokołu); blat przykrywa ją jak bok (`worktops.js`).
Stronę zawiasów pojedynczych drzwi wybiera się w edytorze wnętrza („Drzwi - zawias z
lewej/prawej”), nie w zakładce Front.

**Przyciąganie boków dokładanych**: `core/sidePanelSnap.js` (`snapSidePanel`, czysta, z testami)
działa przy przeciąganiu i dodawaniu „boku dokładanego”: przyciąga do boków szafek **łącznie z
blendami**, wyrównuje krawędzie tył/przód, do ścian tylko gdy nie złapał żadnej szafki, i
wypycha bok z każdej szafki/boku, na który nachodzi (najbliższe wolne miejsce w pokoju, najpierw
w bok). Samo przeciąganie śledzi podstawę boku na płaszczyźnie podłogi (zakotwiczone do ekranu),
a nie na płaszczyźnie wysokości chwytu.

**Okleinowanie**: `engine/edgeBanding.js`. Domyślnie wszystkie cztery krawędzie (żadna dla
„Plecy”/„Blat”); `project.edgeBanding` mapuje klucz formatki `category|name|length|width` (ta
sama tożsamość co w zagregowanej liście formatek, więc dotyczy wszystkich identycznych formatek)
na wartości logiczne `[long1,long2,short1,short2]`. Formatka z `materialId` ma klucz z materiałem na końcu
(osobne ustawienia dla tych samych wymiarów w różnych materiałach; stary klucz bez materiału działa zapasowo). Edytowane kliknięciem krawędzi ikonki w
tabeli Formatki w hubie (`ui/edgeBandingUi.js`); zasila metry w Okuciach/kosztach i etykiety
planu rozkroju.

**Rozmieszczanie szafek na ścianie**: `core/wallFill.js` (czyste, z testami) + okno `ui/wallFillModal.js`
(przycisk w Narzędziach). Jeden rząd na raz (dolne / wiszące / słupki, wymiary z `createModuleObject` albo z
szafki-wzoru, kopiowanej z wnętrzem przez `cloneModuleWithNewIds`). `findFreeSegments` wylicza wolne odcinki ściany
w pasie rzędu (głębokość + front, wysokość rzędu): blokują szafki/boki/blendy (też z sąsiedniej ściany w
narożniku), otwory na ścianie (z odstępem) i strefa przejścia przed drzwiami. `divideSegment` — tryby `standard`
(katalog szerokości, najmniejsza reszta, potem bliżej 600 mm), `equal`, `fixed` (`600, *, *`), `ratio` (jak
`distribution` frontów); reszta na blendę (`project.sidePanels`, lico równo z frontami) albo rozciągnięcie szafek.
`wallToWorld`/`worldToWall` — przeliczenie pas ściany ↔ pokój (oś X szafki zawsze rośnie z `u`).
Edycja wstawionego rzędu (przycisk „Zmień podział rzędu” w sekcji Wymiary prawego panelu): `findRowAround` rozpoznaje
rząd geometrycznie (stykające się szafki tego samego typu, obrotu, odsunięcia od ściany i wysokości + blendy na końcach —
działa też dla rzędów ustawionych ręcznie; bez szafek narożnych/ślepych), okno startuje w trybie „Stałe + reszta” z obecnymi
szerokościami, a `findFreeSegments(..., { ignoreIds })` nie traktuje szafek rzędu jako przeszkód. `replaceFillRow` zmienia
rząd na miejscu: szafki używane ponownie po kolei od lewej (wnętrza zostają), brakujące = kopie zaznaczonej, nadmiarowe usuwane,
blendy rzędu zastępowane nowymi.
Odsunięcie tyłu szafek od ściany (szczelina na instalacje): `project.wallFill.wallGap` per rząd
(`getWallGap`/`setWallGap`; bez ustawienia dolne i słupki 50, wiszące 0), pole w oknie. Tak samo w projekcie zapisane są
odstęp od otworów i strefa przed drzwiami (`project.wallFill.openingMargin`/`doorPassage`, `getClearance`/`setClearance`,
domyślnie 50/600) — też w trybie „Zmień podział rzędu”. Funkcje `core` dostają je
jawnie (`opts.wallGap`, domyślnie 0). `rowProfile(..., { wallGap })` daje `gap` i `frontPlane` = odsunięcie +
korpus z plecami + front (`frontAllowance(project, mod)` = grubość płyty + odsunięcie frontu od korpusu
`front.bodyGap`, domyślnie 2 mm — `frontBodyGap` w `core/state.js`, pole w zakładce Front; to samo odsunięcie
rysuje 3D frontów i blend; front wpuszczany = 0) — od `frontPlane` liczą się narożniki L/U (szafka L
odsunięta od obu ścian, odsunięcie szafki ślepej, blenda, zaślepka, przejście U). Obrys szafek w `findBlocked`
obejmuje front, więc szafka z prostopadłej ściany odcina pas aż do lica swoich frontów. Blat (`worktops.js`)
przykrywa szczelinę (dochodzi do ściany) i liczy `overhang` przed frontami; kontrola projektu ostrzega < 15 mm.
Tryb „Kuchnia L/U” w tym samym oknie: `core/kitchenRun.js` (czyste, z testami) — `planKitchenRun` liczy plan na
kopii projektu (podmienia `state.project` jak `validate.js`): najpierw narożniki (`L` = szafka narożna S×S,
`blind` = szafka ślepa odsunięta tak, by drzwi minęły lico frontów sąsiedniej ściany + blendę narożną, `dead` =
zaślepka + blenda), potem `findFreeSegments` + `divideSegment` na każdej ścianie z resztą z dala od narożnika;
`applyKitchenRun` dokłada gotowe obiekty. Ściany w kolejności zgodnej z zegarem (koniec ściany = początek
następnej), ostrzeżenie o przejściu w U < 1200 mm.
Zmiana istniejącej kuchni L/U (przycisk „Zmień podział kuchni L/U” w prawym panelu zwykłej szafki i szafki narożnej):
`findKitchenRunAround` rozpoznaje geometrycznie ściany połączone narożnikami (szafka L, ślepa, zaślepka martwego
narożnika + blenda narożna), ich ustawienia, zasięg skrajnych ramion i obecne szerokości (`customFromRun` wpisuje je
jako własne szerokości odcinków); `planKitchenRun(..., { ignoreIds })` liczy, jakby kuchni nie było, a
`replaceKitchenRun` zmienia ją na miejscu (szafki na ścianie po kolei od lewej, szafka L / ślepa w tym samym
narożniku zachowują wnętrza; blendy i zaślepki od nowa).

**Szafka ślepa i okucia narożne**: szafka ślepa to zwykła szafka z `mod.blindCorner = { active, side, frontWidth,
fitting }` — `core/blindCorner.js` (czyste, z testami): `applyBlindCorner` na końcu `recalculateLayout` przycina
fronty do otworu drzwi, `getBlindPanel` daje zaślepkę części ślepej (formatka „Zaślepka szafki ślepej”, kategoria
Front; rysowana w 3D i w rzutach ścian), `blindGeometry().blindReach` = od boku po stronie ślepej do drzwi.
Mocowanie drzwi szafki ślepej `blindCorner.mount` (`BLIND_MOUNTS`): `'listwa'` (domyślne) — listwa
`stileWidth` (100 mm) między wieńcami przy krawędzi otworu, drzwi na zawiasie równoległym nakładanym Blum 79B9950
(prowadnik na tylnej płaszczyźnie listwy, `PARALLEL_PLATE_INSET` 21,5 mm), zaślepka przykręcona do listwy;
`'zaslepka'` — zawias równoległy wpuszczany 79B9550 na zaślepce; `'bok'` — zwykły zawias na boku z dala od narożnika
(Magic Corner). Stronę zawiasów wymusza `applyBlindCorner` (`blindHingeSide`); `mountingData` drzwi na listwie /
zaślepce ma `parallelMount`, więc otwory prowadników nie trafiają na bok (`cabinetDrillings.js` daje formatkę
„Listwa szafki ślepej” z otworami). `minOpening`/`mounts` w katalogu okuć → kontrola otworu w świetle i mocowania.
`core/cornerFittings.js` to **jedyny** katalog okuć narożnych (LeMans, Magic Corner, Cornerstone, karuzele…;
`kind: 'blind'` dla szafki ślepej, `'corner'` dla `mod.cornerFitting` szafki L) — pozycja na liście okuć
(`hardware.js`) i ostrzeżenia wymiarów w kontroli projektu. UI: sekcja „Narożnik” (`ui/blindCornerProperties.js`).

**Zawieszki Camar 818**: `core/hanger.js` (czyste, z testami), pole `mod.hanger = { active, topOffset }`, przełącznik w sekcji Plecy
(plecy wpuszczane, cofnięte min. 15 mm od tyłu boków). 3 kołki Ø10 × 12,5 w boku (65 / 97 / 129 od góry, oś `insetOffset − 5` od
tyłu), 2 otwory Ø10 w plecach (rysunek producenta: Ø12, min. Ø10) (69 i 119 od góry, 18 od boku) — `getCabinetPanels`, lista okuć (`hangerHardware`), ostrzeżenie w
kontroli, 3D w `viewer3d.js` (typ materiału `hanger`). Nośność 70 kg ze sklepu, niezweryfikowana na karcie producenta.

**Kontrola projektu**: `core/validate.js` (`validateProject`) zasila sekcję huba „Kontrola
projektu” (`ui/projectCheck.js`): kolizje, granice pokoju, za szerokie drzwi/półki, formatki
niemieszczące się w płycie (arkusz minus obrzeże `cutPlan.trim`, jak w rozkroju), szuflady za płytkie (`drawerSpec().fitsDepth`) i za niskie (`fitsHeight`: wnęka < najniższy wariant systemu, MOVENTO `comps.fits`), otwory. Narożniki: `core/cornerChecks.js` (czyste, z testami) — front przy narożniku
vs lico frontów prostopadłego ciągu (błąd, gdy zachodzi; ostrzeżenie < 30 mm), szafka narożna L w kolizjach jako
dwa ramiona (`footprintBoxes`), przejście między dolnymi ciągami naprzeciw siebie (< 1200 ostrzeżenie, < 1067 błąd).

**Materiały frontów**: fronty mają własny cennik, a nie jedną wspólną cenę jak pozostałe
kategorie formatek (Korpus/Szuflada/Plecy mają po jednej cenie zł/m²) —
`project.pricing.frontMaterials[]` (`{id, name, pricePerM2}`, `core/state.js:
ensurePricingDefaults`, zmigrowane ze starej pojedynczej wartości `pricing.materials.Front`
jako pozycja „Standard”, żeby nikt nie stracił wpisanej ceny). Każdy front może mieć
`front.materialId` (wybierany per front w zakładce Front w `ui/properties.js`); brak albo
wskazanie na usuniętą pozycję po cichu przechodzi na pierwszą pozycję cennika
(`engine/cost.js: calculateProjectCost` — celowo bez wiersza „nieznany materiał”). Ten sam
cennik i ta sama zasada dotyczą samodzielnych „boków dokładanych” i blend —
`sidePanels[].materialId`, wybierane przez wspólne `materialSelectHtml()`/`bindSidePanelInputs()`
w `ui/sidePanelProperties.js` (ich formatka też ma kategorię `"Front"`, patrz
`getSidePanelParts`/`getBlendaParts` w `engine/cabinet.js`). Klucze tożsamości formatek w
`calculateParts`/`calculateAllProjectParts` zawierają `materialId`, więc dwa fronty o tych
samych wymiarach w różnych materiałach nigdy nie zleją się w jeden wiersz listy.
`ui/kosztorysModal.js` renderuje po jednym edytowalnym wierszu na pozycję cennika
(dodaj/zmień nazwę/usuń) w istniejącej tabeli „Materiały płytowe” i woła
`initPropertiesPanel()` po zmianach struktury cennika, żeby wybór materiału przy froncie był
aktualny.

**Dekor korpusu per szafka**: `mod.materials.korpusDecor` (pole w Konstrukcji). `collectProjectParts` zmienia kategorię
formatek „Korpus” tej szafki na „Korpus: <dekor>” (cokół — gdy cały bieg ma jeden dekor; panel poziomy i bok dokładany
z wypełnionym „Dekor” też), więc kosztorys (cena w `pricing.materials["Korpus: …"]`, bez wpisu = cena Korpus), rozkrój,
CSV i FC2 rozdzielają dekory same. Reguły i kolejność po kategorii bazowej: `baseCategory` (`core/materialCatalog.js`).
`calculateModuleParts` (rysunki, instrukcje) zostaje przy „Korpus”.
**Grubość płyty per szafka**: `core/boardThickness.js` — `moduleBoardThickness(mod, project)` = grubość z nazwy dekoru
korpusu („U702 ST9 18mm”, „W1000 PM/ST9 19mm”, `decorThickness`), inaczej `project.materials.boardThickness`. Wszystkie
miejsca liczące szafkę (layout, zoneTree, formatki, wiercenia, instrukcje, 3D, skos, narożna) biorą grubość z niej — nie
czytaj `project.materials.boardThickness` tam, gdzie jest szafka. Zmiana dekoru tylko przez `setModuleKorpusDecor`
(`core/korpusDecorChange.js`; panel i pilot `set`), które dopasowuje wnętrze (rescaleSubtree, grubość półek/przegród).
Bok dokładany / panel poziomy: dekor z grubością w nazwie ustawia ich grubość (pole Dekor z podpowiedziami z bazy).
W 3D kolor płyty zależy od dekoru: `core/decorColors.js` (`partColor` z userData bryły — dekor szafki dla korpusu/półek,
„Dekor” panelu, materiał frontu z cennika poza pierwszym; kod Egger W/H/F/U wybiera rodzinę barw), używane w
`materialFor` w `meshBuilders.js` (jasne kolory w trybie przezroczystym pomijane). Struktura dekoru w widoku
realistycznym: `core/decorTexture.js` (czyste, z testami: `decorTextureSpec` — drewno / kamień z kodu Egger H / F albo
nazwy, `grainAxis` — kierunek słojów płyty) + `render/decorTextures.js` (tekstura z canvasa z cache, `grainBoxGeometry` —
osobna geometria z UV w mm; zwykłej geometrii `addBox` nie ruszaj). Zdjęcie próbki dekoru zastępuje teksturę generowaną:
kolekcja Firestore `decorTextures` (`saveDecorTextureToCloud` itd., rekord przez `normalizePhoto`), wgrywane pod
podświetloną pozycją legendy. Klucz zdjęcia (`textureKey`) dla dekoru z kodem Egger to sam kod („H1180”) — jedno zdjęcie
na wszystkie grubości i struktury; zdjęcia doczytują się z chmury pojedynczo, gdy dekor pojawi się w scenie
(`setDecorPhotoLoader` w `main.js`). W bazie są zdjęcia płyt Egger z katalogu SAS (cała płyta, 2800 mm, słoje poziomo).
Swiss Krono: lista dekorów producenta z kolorem próbki w `core/data/swissKronoDecors.js` (w podpowiedziach jako
„Swiss Krono D3025 OW Dąb Sonoma”), rozpoznanie w `core/swissKrono.js` (tylko z nazwą producenta — kody U pokrywają się
z Egger; klucz zdjęcia „SK-<kod>”), zdjęcia raportów ze strony producenta wgrywa `scripts/swisskrono/zdjecia.js`. Wieńce L szafki narożnej i bryły skosu (`ExtrudeGeometry`) mają UV w mm z samej
ekstruzji, więc dostają teksturę bez osobnej geometrii. Blat: dekor „Blat” w pasku materiałów Produkcji
(`DECOR_CATEGORIES`), bryła typu `worktop` przez `addBox` (`partMaterial` z `userData.worktop`, klucz legendy „B:…”);
bez dekoru domyślnie drewniany. Legenda w lewym dolnym rogu widoku 3D
(`projectDecorLegend` → `renderDecorLegend` w `viewer3d.js`), ukryta, gdy nic nie ma własnego koloru. Kolor frontu
liczy się z nazwy materiału (jak dekor blendy), więc ta sama nazwa = ten sam kolor; nietknięty „Standard” domyślny.
`partMaterial` daje bryle pozycję legendy z kluczem (`key`); przycisk „Kolory: rzeczywiste / materiały” (`colorMode` w
`meshBuilders.js`, localStorage) maluje bryły kontrastową paletą po kolejności legendy (`materialPaletteMap`), a kliknięcie
pozycji legendy ustawia `highlightKey` — bryły innych materiałów półprzezroczyste; pod podświetloną pozycją pole
„Zamień w całym projekcie na” → `replaceMaterial` (`core/materialReplace.js`, czyste, z testami): korpusy (przez
`setModuleKorpusDecor`), boki/panele (grubość z dekoru), cokół, fronty i czoła blend (cennik po nazwie), dekor szuflad.

**Materiał cokołu**: `mod.legs.plinthMaterial` — `core/plinthMaterial.js` (`plinthMaterial`, czyste, z testami): puste = jak
fronty szafki (najczęstszy `materialId` jej frontów → formatka kategorii Front z `materialId`), `'korpus'`, `'front:<id>'`,
`'decor:<dekor>'` („Korpus: <dekor>”). Bieg cokołu łączy tylko szafki o tym samym materiale. Pole „Materiał cokołu”
w sekcji Nóżki i Cokół; w 3D cokół w kolorze materiału. Materiał frontu może mieć `board` (płyta formatek, pole
„Płyta formatek” w Kosztorysie); lakier bez wpisu tnie się z MDF dwustronnego W908 z bazy SAS (`frontMaterialBoard`,
`LACQUER_BOARD` w `core/materialCatalog.js`), widać to w kolumnie Materiał listy formatek.
Kolor lakieru: materiał frontu może mieć `color` (pole „Kolor (RAL / NCS)” w Kosztorysie, podpowiedzi + próbka) —
`core/lacquerColors.js` (czyste, z testami): RAL Classic z tabeli `core/data/ralClassic.js` (wygenerowana z pakietu
ral-colors, MIT, + RAL 6039; polskie nazwy w `core/data/ralNamesPl.js`), NCS przeliczany wzorem (port ncs-color, MIT) — każdy
poprawny kod; podpowiedzi = cały wzornik NCS 1950 (`core/data/ncsStandard.js`, same kody), `lacquerWarning` ostrzega o kodzie
spoza wzornika (pole w Kosztorysie i kontrola projektu). Kod idzie do opisu formatki
(„Front: Lakier RAL 9016 (…)”), legendy i daje prawdziwy odcień frontów w 3D; dekor z kodem RAL/NCS też.

**Oferta dla klienta**: `core/offer.js` (czysta: ustawienia w `project.offer`, `buildOfferHtml`)
+ karta „Oferta dla klienta” w sekcji Kosztorys huba (`ui/productionHub.js`). Pokazuje tylko
zakres + brutto/netto/VAT (bez kosztów/marży); obraz 3D pochodzi z `captureViewerSnapshot()`
(`render/viewer3d.js`, bieżący widok kamery).

**Biblioteka szafek**: `core/moduleLibrary.js` + `ui/moduleLibraryModal.js` (przycisk „Biblioteka
szafek” w lewym panelu) przechowują szablony modułów w `localStorage` (eksport/import JSON do
przenoszenia między komputerami). Wstawianie idzie przez `addModuleFromTemplate` /
`cloneModuleWithNewIds` (`core/state.js`), które przemapowują id elementów **oraz** odwołania
`baseZone.bound*` między elementami (używane też przez `duplicateModule`).

**Mebel z pliku**: `core/furnitureImport.js` (czyste, z testami) + przycisk „Wstaw mebel z pliku” w Narzędziach. Plik
`{ format: "gsn-furniture", name, modules, sidePanels }` (pozycje względem mebla) — mebel staje na prawo od istniejących
szafek, moduły przez `cloneModuleWithNewIds`, wspólne `groupId`. Pliki mebli z rysunków klientów leżą w `meble-import/`
(poza gitem).

**Baza cen**: `core/priceLibrary.js` (rząd przycisków na górze Kosztorysu,
`ui/kosztorysModal.js`) — jedna migawka `project.pricing` w `localStorage` (ceny płyt/okuć,
cennik materiałów frontów), którą można zapisać z jednego projektu i zastosować w innym, żeby
nie przepisywać cen przy każdym nowym projekcie. Ten sam wzorzec zapisu/eksportu co biblioteka
szafek, ale jeden slot (nie nazwana lista), bo nie ma realnej potrzeby kilku cenników naraz.
`applyPriceDefaults` nigdy nie usuwa niczego, czego migawka nie zna — tylko nadpisuje pasujące
kategorie płyt/okuć i dopasowuje materiały frontów **po nazwie** (nie po id, bo id są
generowane niezależnie w każdym projekcie), aktualizując cenę albo dodając brakujący.

**Katalog SAS**: `core/sasCatalog.js` (czyste, z testami). Ceny po rabacie są poufne, a repo publiczne — katalog NIE jest w gicie:
leży w Firestore (kolekcja `sasCatalog`: `meta` + `part-N` z wierszami jako JSON, `saveSasCatalogToCloud`/`loadSasCatalogFromCloud`
w `storage.js`, reguła w `firestore.rules`), wgrywany w Kosztorysie przyciskiem „Wgraj katalog SAS” z pliku `sasCatalog.json`.
Pole „Szukaj w bazie SAS” przy płytach (cena/m² = cena arkusza / arkusz z nazwy albo z `cutPlan`) i okuciach przepisuje cenę do pola;
powiązanie w `pricing.sas = { hardware, materials }`. Nowy cennik: `scripts/sas/` — `odbierz.js` (serwer 127.0.0.1:8765) +
`pobierz.js` wklejony w konsolę zalogowanego panelu SAS + `buduj.js <katalog> <data> <poprzedni .xlsx>` → „Cennik SAS z rabatami
<data>.xlsx” i `sasCatalog.json` (oba na Dysk: Meble Leszko/00 Baza, nigdy do repo). Procenty rabatów czyta z zakładki „Rabaty”
poprzedniego cennika; przypisanie grup nowym pozycjom w `scripts/sas/rabaty.js`.
Dobór okuć: `sasSuggest` (zawias = 71B3550 + 173L6100, komplet szuflady → zestaw SAS „Szuflada Blum <system> … <NL> <wys.>”
na wkręty, 40 kg, biały, MOVENTO = prowadnice + sprzęgła T51.7601 L/P, nóżki, siłownik HK-XS wg LF, drążek fi 25 + rozety, konfirmaty + kołki,
kody Blum w nazwie, też bez słowa „Blum”; pozycje w opakowaniach/odcinkach mają `list.per` — ułamek na sztukę okucia, z niego ilość
do koszyka i cena); powiązanie z Kosztorysu
(„indeks+indeks”) ma pierwszeństwo (gdy równe doborowi, `hardwareSasRows` zwraca dobór — tylko on zna `per`), Koszyk: `core/sasBasket.js` —
hub „Okucia i okleina” pokazuje pozycję SAS, cenę i stan, „Do koszyka SAS” kopiuje `GSN-SAS-KOSZYK [[nr produktu, ilość]]`, a zakładka
`BASKET_BOOKMARKLET` na stronie sklepu dodaje je przez `POST /pl/web/basket/add` (zamówienie składa użytkownik).

**Katalog Heban**: `core/hebanCatalog.js` (czyste, z testami) — drugi hurtownik obok SAS, ten sam wzorzec: poza gitem, w Firestore
(kolekcja `hebanCatalog`, wspólne `saveCatalogToCloud`/`loadCatalogFromCloud` w `storage.js` dla obu katalogów, reguła w
`firestore.rules`), wgrywany w Kosztorysie przyciskiem „Wgraj katalog Heban” z pliku `hebanCatalog.json`. Wiersz: [kod towaru,
nazwa, jednostka, cena brutto, grupa, id artykułu]. Ceny w panelu Hebanu to już ceny kontrahenta (bez tabeli rabatów). Płyty
Heban sprzedaje na m² — `hebanSheetsToM2(row, arkusze)` (2 × 5,796 = 11,592); `hebanBlumCode` czyta kod Blum, kolor (SW = biały,
IG = szary indium, OG = antracyt) i stronę (LI / RE / R+L) z kodu towaru. Kody Hebanu mają w środku po kilka spacji — trzymaj je
bez zmian (import CSV koszyka Hebanu: `Code;Quantity;Unit`), porównuj po ściśnięciu (`hebanFromText`). Nowy cennik: `scripts/heban/`
— `odbierz.js` (serwer 127.0.0.1:8765) + `pobierz.js` wklejony w konsolę zalogowanego panelu Heban (Comarch B2B, API
`/api/items/treeXl`, `articleListXl`, `articleFromListXl`; ok. 25 tys. pozycji, 30–40 min) + `buduj.js <katalog> <data>` →
`hebanCatalog.json` i „Cennik Heban <data>.xlsx” (na Dysk: Meble Leszko/00 Baza, nigdy do repo). `buduj.js` pomija pozycje bez ceny
i podmienia błędne nazwy z panelu (ta sama nazwa z obcym kodem Blum przy wielu towarach, np. „378M4502SA TANDEMBOX…” przy częściach
Merivobox) na kod + grupę.
Kosztorys: pole „Szukaj w bazie Heban” przy płytach (cena/m² wprost) i okuciach, powiązanie w `pricing.heban = { materials: { kategoria:
kod }, hardware: { nazwa: "kod×ilość|kod×ilość" } }` (separator `|`, bo kody mają spacje i „+”); `hebanSuggest` (zawias 71B3550 + 173L6100,
MOVENTO prowadnice B + sprzęgła T51.7601 L/R, kody Blum w nazwie, kod z przyrostkiem „70T3550.TLMB”, bez pozycji promocyjnych/zestawów)
nóżka kuchenna H-xx bez klipa); pod każdym okuciem ceny z obu hurtowni (tańsza pogrubiona, klik wpisuje cenę).
**Dobierz ceny z hurtowni** (jeden przycisk nad tabelą płyt w Kosztorysie): płyty — `core/boardMatch.js` (czyste, z testami):
`pickBoard(sasRows, hebanRows, dekor)` dopasowuje kod dekoru (U702, HD3037, D3025, przy HDF numer „110”), grubość, rodzaj (HDF/MDF)
i strukturę, pomija II gatunek / trudnopalne / wilgocioodporne / PerfectSense / blaty / laminaty / obrzeża (chyba że dekor je ma); hurtownia
wg producenta (Egger, Woodeco, Kronospan - SAS; Swiss Krono - Heban; brak - druga; producent nieznany - tańsza), dekor wiersza z
`categoryDecor` (`Korpus: …`, `Plecy: …` albo `project.materials.decors`); brak w obu = cena bez zmian. Okucia wszystkie z jednej
hurtowni: `pricing.hardwareSource` = `sas` | `heban` (select obok przycisku). Istniejące powiązanie (pole wyszukiwania) ma pierwszeństwo.
Układ Kosztorysu: przyklejony pasek sum (`.kz-sticky`), pasek narzędzi (dobór cen + zwijane „Cenniki i katalogi”), sekcje `<details
class="kz-sec">` z sumą w nagłówku (stan otwarcia w localStorage `kz-open-<id>`), kolumna „Źródło” (`.kz-src`, liczona w `renderCompare`: cena
= cena SAS / Heban / ręcznie / brak), pola wyszukiwania SAS/Heban i porównanie w wierszu `.kz-edit-row` rozwijanym ołówkiem; okucia w grupach
z `core/costGroups.js` (`groupHardware`, czyste, z testami). Wiersz materiału frontu: „Front: <nazwa>” + płyta formatek pod spodem,
ołówek (`data-edit="price"`) jak w każdym wierszu, nazwa / kolor / płyta / przypisanie pod ⚙ (`data-edit="front"`). Wiersz ceny jest
wspólny dla płyt, frontów i okuć (`priceEditRowHtml`, `priceInputFor`, porównanie `.kz-compare` z `boardOffers` / `hardware*Rows`); dobór cen wycenia front płytą (`frontMaterialBoard(mat) || mat.name` przez `pickBoard`), powiązanie pod
kluczem `Front:<id>` w `pricing.sas.materials` / `pricing.heban.materials`.
**Cennik na telefon**: dawna aplikacja „Cennik SAS i Heban” (artefakt claude.ai) z danymi i skryptami leży w `cennik-mobilny/`
(poza gitem, ceny poufne) — opis, formaty danych, rozpiska Merivobox i plan etapów 2b–4 w `cennik-mobilny/README.md`.
**Strona „Cennik”** (etap 4, przycisk na górnym pasku): `core/priceSearch.js` (czyste, z testami — `buildItems`, `searchItems`,
`drawerQuote` przez `sasSuggest` / `hebanSuggest`, `csvSas` / `csvHeban`) + okno `ui/priceListPage.js`; dane z katalogów w Firestore.
**Szuflady Blum w wycenie**: `core/blumDrawer.js` (czyste, z testami) — opcje `pricing.blumDrawer = { color: B|S|A, kg: 40|70,
eVariant: reling|boxcap, fix: W|I }` (`drawerOptions`, domyślnie biały, 40 kg, reling, wkręty; wiersz selektów nad tabelą okuć) i
`merivoboxRecipe(wys., NL, opcje)` — części kompletu MERIVOBOX (boki 470{M dla E}{NL}2S para, prowadnica 450/453.{NL}1B, mocowanie frontu
ZF4.1002 / ZF4.10I2 ×2, przy E górne ZF4.5002 / ZF4.50I2 ×2, zaślepki ZA4.5400 ×2 i ABD.1000 ×2, uchwyt ZB4{wys.}000S, E: Boxcap
ZL4.{NL}S.E albo reling ZR4.{NL}RS.ERE + ZB4E00AK ×2; sprawdzone na rozbiciu zestawu SAS T00000-999). Heban liczy komplet z części,
SAS wybiera gotowy zestaw „Szuflada Blum …” wg opcji (`sasSuggest(rows, nazwa, opcje)`, też koszyk SAS w hubie).

**Lokalna kopia zapasowa**: `core/localBackup.js` trzyma w `localStorage` kopię
*niezapisanej* pracy (co 20 s i przy ukryciu karty; czyszczona, gdy projekt zgadza się z kopią
w chmurze). Przy starcie `main.js` proponuje jej przywrócenie; przywrócony projekt celowo NIE
jest powiązany z projektem w chmurze (`loadedProjectId = null`), żeby autozapis nigdy niczego
po cichu nie nadpisał. Uszkodzona kopia (odrzucona przez `applyProjectData`) jest usuwana.

**Dane z zewnątrz**: `applyProjectData` i `cloneModuleWithNewIds` (szablony z biblioteki / pliku)
przepuszczają dane przez `core/projectSanitize.js`: wymiary i pozycja jako liczby, z napisów
technicznych (id, powiązania, ustawienia) znikają znaki HTML/JS (`< > " ' & \` i grawis); tekst użytkownika (`name`, `decor`,
oferta…) zostaje i musi iść przez `escapeHtml`. Nowe pole z wolnym tekstem dopisz do `FREE_TEXT_KEYS`.

**Zapis a autozapis**: `storage.js` liczy „generację” projektu (wczytanie, ręczny zapis, usunięcie);
autozapis sprawdza ją po każdym `await` i rezygnuje (`stale`), zamiast nadpisać cudzy znacznik
zapisu albo odtworzyć usunięty dokument. „Zapisz jako NOWY” pod istniejącą nazwą pyta o nadpisanie.
Przywrócenie wersji najpierw zapisuje ją w chmurze, dopiero potem podmienia stan aplikacji.
Skróty Ctrl+Z/Y i R nie działają przy otwartym oknie (`.modal-overlay`/`.hub-overlay`), a zmiany
ustawień w hubie (oferta, ceny, rozkrój, DXF) wołają `scheduleCheckpoint()`.

**Historia wersji**: przed nadpisaniem projektu w chmurze (ręczny zapis, autozapis najwyżej raz
na 10 min, przywrócenie) `storage.js` archiwizuje poprzednią zawartość w podkolekcjach
`projects/{id}/versions` (metadane, do listy) i `projects/{id}/versionData` (pełny JSON
projektu jako napis), zachowując 60 najnowszych. UI: `ui/versionHistory.js` (przycisk
„Historia”). Wymaga reguły dla podkolekcji w `firestore.rules`. Testy mockują Firestore w
pamięci (`core/storage.test.js`).

**Logowanie**: lista dozwolonych kont Google (wszystkie współdzielą kolekcję `projects`).
Logowanie Google (`signInWithGoogle` / `signOutUser` / `onAuthChange` / `getCurrentUser`,
podpięte w `main.js`, przycisk w `layout.js`). Każda funkcja chmurowa przerywa przez
`requireOwner()`, jeśli zalogowanego e-maila nie ma w `ALLOWED_EMAILS` (`core/access.js`, wspólne z
`api/gemini.js`).
Prawdziwą bramką jest `firestore.rules` (te same e-maile) — jednorazowa konfiguracja konsoli
(włączenie dostawcy Google, publikacja reguł) jest opisana w `FIREBASE.md`. Sprawdzenie po
stronie klienta służy tylko do czytelnego komunikatu błędu.
Dodanie/usunięcie użytkownika = edycja `ALLOWED_EMAILS` w `core/access.js` **i** listy w
`isOwner()` w `firestore.rules`, potem ponowna publikacja reguł.

### Import szkicu AI

`api/gemini.js` to funkcja Vercela: POST `{ base64Image, mimeType }` z nagłówkiem
`Authorization: Bearer <token ID Firebase>` (`getIdToken()` ze `storage.js`). Token sprawdza
`api/_lib/firebaseToken.js` (podpis RS256 kluczami Google przez WebCrypto, bez firebase-admin), e-mail musi
być w `core/access.js` — bez tego 401/403 i nic nie idzie do płatnego Gemini. Walidacja zapytania i
wyciąganie tablicy z odpowiedzi: `api/_lib/sketch.js`; klucz w nagłówku `x-goog-api-key`, limit czasu 55 s.
Odpowiedź: `{ modules: [...] }`. Klient zmniejsza zdjęcie do 1600 px (limit 4,5 MB Vercela), a dane od
modelu traktuje jako niezaufane: `core/aiSketchImport.js` (`sanitizeAiModules` — biała lista typów,
zakresy wymiarów; `buildModulesFromAi` — szafki z `createModuleObject`). Pomocnicze pliki i testy
funkcji leżą w `api/_lib/` (Vercel nie robi z `_` endpointów — nie kładź testów bezpośrednio w `api/`).
Wymaga zmiennej środowiskowej `GEMINI_API_KEY` na Vercelu.

## Konwencje i pułapki

- **XSS**: UI budowane jest z szablonów tekstowych przez `innerHTML`. Każda wartość pochodząca
  od użytkownika (nazwa modułu, nazwa projektu wczytana z Firestore) musi przejść przez
  `escapeHtml()` z `src/utils/dom.js` przed wstawieniem.
- **Jednostki**: wszystkie wymiary w milimetrach.
- **Helpery liczbowe** (`num` — liczba z pola albo wartość domyślna, `round1`, `fmtMm`,
  `evalDimensionExpr`) są w `src/utils/math.js` — importuj je, nie kopiuj do kolejnych plików.
- **Scalanie domyślnych**: lokalne pola `mod.front` / `mod.construction` / `mod.backPanel`
  nadpisują domyślne wartości projektu przez rozłożenie obiektu — zawsze czytaj je scalone.
- Tylko ESM (`"type": "module"` w package.json); brak `vite.config.*` — domyślne ustawienia Vite.
- Angielskie identyfikatory w kodzie: `tall_cabinet` = słupek, `upper_cabinet` = szafka
  wisząca, `corner_cabinet` = szafka narożna, `sidePanels` = boki dokładane i blendy,
  `backPanel` = plecy, `legs` = nóżki, `openings` = otwory w ścianach, `edgeBanding` =
  okleinowanie, `worktops` = blaty. Formatki wieńców mają nazwy `W###`.
