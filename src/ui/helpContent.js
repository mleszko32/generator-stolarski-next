// src/ui/helpContent.js
//
// Treść instrukcji obsługi (okno „Pomoc”, ui/helpModal.js). Stały tekst pisany tutaj -
// HTML jest zaufany (nie pochodzi od użytkownika). Przy zmianie nazwy przycisku albo
// nowej funkcji zaktualizuj odpowiednią sekcję, żeby instrukcja zgadzała się z ekranem.
// Każda sekcja: { id, title, icon (Tabler), body (HTML) }.

export const HELP_SECTIONS = [
  {
    id: "start",
    title: "Pierwsze kroki",
    icon: "rocket",
    body: `
      <p>Program służy do projektowania zabudów (kuchnie, szafy) i przygotowania produkcji:
      list formatek, planu rozkroju, rysunków z wierceniami, listy okuć i wyceny.</p>
      <h4>Układ ekranu</h4>
      <ul>
        <li><b>Lewy panel</b> - menu Dodaj i Narzędzia, wyszukiwarka oraz lista elementów projektu (szafki, boki, blendy) pogrupowana po meblach.</li>
        <li><b>Środek</b> - widok 3D pomieszczenia (albo edytor „Wnętrze 2D”).</li>
        <li><b>Prawy panel</b> - właściwości zaznaczonej szafki, boku albo blendy.</li>
        <li><b>Górny pasek</b> - tryby <b>Projekt / Produkcja / Wycena</b>, cofnij/ponów,
        Pomieszczenie, logowanie i zapis w chmurze.</li>
      </ul>
      <h4>Typowa kolejność pracy</h4>
      <ol>
        <li>Ustaw wymiary pomieszczenia i otwory (okna, drzwi) - przycisk <b>Pomieszczenie</b>.</li>
        <li>Dodaj szafki ręcznie albo użyj <b>Rozmieść szafki (ściana / L / U)</b>.</li>
        <li>Dopasuj wymiary i wnętrza szafek (prawy panel, <b>Wnętrze 2D</b>).</li>
        <li>Sprawdź projekt: tryb <b>Produkcja</b> → <b>Kontrola projektu</b>.</li>
        <li>Pobierz listy, rozkrój i rysunki (tryb <b>Produkcja</b>), przygotuj wycenę (tryb <b>Wycena</b>).</li>
        <li>Zapisz projekt w chmurze (<b>Zapisz projekt</b>).</li>
      </ol>
      <p class="help-note">Wszystkie wymiary podaje się w milimetrach. W polach wymiarów można wpisać
      działanie, np. <code>400+18</code> albo <code>1200/2-18</code>.</p>`,
  },
  {
    id: "pomieszczenie",
    title: "Pomieszczenie i otwory",
    icon: "home",
    body: `
      <p>Przycisk <b>Pomieszczenie</b> na górnym pasku otwiera okno z szerokością, głębokością
      i wysokością pokoju. Punkt (0, 0) to tylny lewy narożnik.</p>
      <p><b>Pokój w kształcie L</b>: w polu <b>Wcięcie</b> wybierz narożnik i podaj, ile mm wcięcie
      zabiera wzdłuż szerokości i głębokości (np. ściana za szafą wnękową). Szerokość i głębokość
      pokoju to wtedy wymiary całego obrysu. W 3D pojawiają się dodatkowe ściany, a kontrola projektu
      zgłasza szafkę, która wchodzi we wcięcie. Rzuty ścian dotyczą czterech ścian zewnętrznych.</p>
      <p>W tym samym oknie dodaje się <b>otwory</b>: okna, drzwi i inne przeszkody na ścianach
      (ściana, odległość od lewego końca ściany patrząc z wnętrza pokoju, szerokość, wysokość,
      parapet). Otwory są rysowane w 3D i na rzutach ścian, a kontrola projektu ostrzega, gdy
      szafka na nie nachodzi. Rozmieszczanie szafek na ścianie omija je automatycznie.</p>`,
  },
  {
    id: "szafki",
    title: "Dodawanie szafek",
    icon: "layout-bottombar",
    body: `
      <p>Na górze lewego panelu jest menu <b>Dodaj</b>:</p>
      <ul>
        <li><b>Szafka dolna</b>, <b>Szafka wisząca</b>, <b>Słupek</b> - zwykłe szafki; nowa staje na prawo od ostatniej.</li>
        <li><b>Szafka narożna</b> - szafka narożna L (dwa ramiona); ustawia się ją w konfiguratorze (przycisk <b>Konfiguruj szafkę narożną</b> w prawym panelu).</li>
        <li><b>Szafka pod skos</b> - szafka pod skos dachu.</li>
        <li><b>Zmywarka 45 / 60 cm</b>, <b>Bok dokładany</b>, <b>Panel poziomy</b>, <b>Blenda</b> - elementy bez korpusu.</li>
      </ul>
      <p>Pod spodem jest jedna lista <b>Elementy projektu</b>: szafki, boki, blendy i zmywarki
      pogrupowane po meblach (grupach), z numerem mebla M1… jak na listach formatek. Nagłówek
      mebla zwija i rozwija jego elementy, elementy spoza grup są w „Bez grupy”. Pole
      <b>Szukaj</b> filtruje listę po nazwie szafki albo mebla, a ikona obok odznacza wszystko.
      W gałęzi mebla nazwy są bez powtarzanej nazwy mebla, a po najechaniu myszą panel poszerza się nad widok 3D, żeby
      długie nazwy były widoczne w całości (prawy panel też się wtedy poszerza i zostaje szeroki, dopóki kursor jest w polu). Po najechaniu na wiersz pokazują się przyciski <b>kopiuj</b> i <b>usuń</b>. Usuwanie jest
      tylko na liście, nie w prawym panelu.</p>
      <h4>Narzędzia</h4>
      <p>Menu <b>Narzędzia</b> obok menu Dodaj:</p>
      <ul>
        <li><b>Rozmieść szafki (ściana / L / U)</b> - wypełnia ścianę albo całą kuchnię szafkami (patrz rozdział „Rozmieszczanie na ścianie”).</li>
        <li><b>Zabudowa wnęki pod skosem</b> - rząd prostokątnych szafek pod skosem (poddasze). Podajesz ścianę kolanową, gdzie skos dochodzi do sufitu, wysokość sufitu, luz pod skosem i szerokości szafek; „Kształt szafek”: <i>dopasowane do skosu</i> - szafki pod skosem są szafkami pod skos (trapez: niski bok = sufit nad lewą krawędzią minus luz, wysoki = nad prawą), a szafka z siedziskiem i szafki pod płaskim sufitem zostają prostokątne; wszystkie stoją na nóżkach z jednym cokołem, więc szuflady są w jednej linii; <i>prostokątne (schodki)</i> - wysokość każdej szafki to najniższy punkt sufitu nad nią minus luz. Każdą szafkę można zmienić: nazwa, szerokość, „Siedzisko / blat” (odznaczone = szafka do samego skosu) i sekcje od dołu (szuflady z ilością, drzwi, drzwi L+P, otwarta; wysokość albo „Półka nad na” od podłogi, półki w środku, drążek); szafki i sekcje można dodawać, usuwać i przesuwać, a „Układ domyślny (A-E)” przywraca startowy układ. Okno pokazuje widok z przodu z wymiarami (też do druku) i zestawienie formatek. Po pomiarze na miejscu otwórz okno ponownie, popraw liczby i kliknij „Przelicz zabudowę” - szafki zabudowy zostaną zastąpione nowymi.</li>
        <li><b>Biblioteka szafek</b> - zapisane szablony szafek (z wnętrzem); eksport i import pliku JSON przenosi je na inny komputer.</li>
        <li><b>Wstaw mebel z pliku</b> - cały mebel (kilka korpusów, blendy) z pliku JSON; staje na prawo od szafek w projekcie, a jego szafki tworzą jedną grupę (przesuwa się w całości, „Rozbij grupę” je rozdziela). Można wybrać kilka plików naraz.</li>
        <li><b>Zbuduj projekt ze zdjęcia (AI)</b> - zdjęcie odręcznego szkicu zamienia się w szafki. Wymaga zalogowania.</li>
      </ul>
      <p>Listy, rysunki, rozkrój, okucia, kontrola i kosztorys są w oknie <b>Produkcja i raporty</b> -
      zakładki <b>Produkcja</b> i <b>Wycena</b> na górnym pasku.</p>`,
  },
  {
    id: "widok3d",
    title: "Widok 3D i ustawianie szafek",
    icon: "cube",
    body: `
      <ul>
        <li><b>Obracanie widoku</b> - przeciągnij lewym przyciskiem w pustym miejscu; <b>przybliżanie</b> - kółko myszy; <b>przesuwanie widoku</b> - prawy przycisk.</li>
        <li><b>Zaznaczenie</b> - kliknij szafkę. <b>Shift + klik</b> dodaje kolejne do zaznaczenia; klik w puste miejsce odznacza.
          Szafka z grupy zaznacza się razem z całą grupą (mebel przesuwa się w całości), ale prawy panel zmienia
          wtedy tylko klikniętą szafkę - w widoku 3D jest ona podbarwiona na niebiesko, a reszta grupy ma jasnoniebieskie krawędzie. Kilka szafek naraz panel zmienia dopiero po dobraniu ich Shift + klik -
          pokazuje wtedy u góry, ilu szafek dotyczą zmiany.</li>
        <li><b>Przesuwanie szafki</b> - przeciągnij ją. Przyciąga się do sąsiadów (styk bok do boku ma pierwszeństwo przed zrównaniem krawędzi), do ścian, do szczeliny od ściany za plecami (dolne i słupki 50 mm) i do lica frontów - także ciągu z prostopadłej ściany w narożniku. Przy przeciąganiu grupy łapią krawędzie wszystkich jej szafek. Szafka zatrzymuje się na sąsiadach, nie przepycha ich.</li>
        <li><b>Linie pomocnicze</b> - w trakcie ruchu widać, co złapało: zielona linia = styk z sąsiadem, niebieska = krawędzie równo, szara = ściana, pomarańczowa = szczelina od ściany, fioletowa = lico frontów. Pomarańczowe wymiary pokazują odstęp do najbliższego sąsiada albo ściany z każdej strony.</li>
        <li>Im bliżej kamera, tym mniejszy zasięg przyciągania - z bliska da się postawić szafkę kilka milimetrów od sąsiada. <b>Ctrl</b> w trakcie przeciągania wyłącza przyciąganie całkiem.</li>
        <li><b>Esc</b> w trakcie przeciągania - szafka wraca na miejsce sprzed ruchu.</li>
        <li><b>Strzałki</b> - przesuwają zaznaczone szafki o 1 mm w kierunku widocznym na ekranie, z <b>Shift</b> o 10 mm; <b>PageUp / PageDown</b> w górę i w dół. Ruch zatrzymuje się na sąsiadach i ścianach.</li>
        <li><b>Odstępy i wyrównanie</b> (prawy panel, pod polami pozycji) - wpisz odstęp od sąsiada albo ściany z lewej / z prawej, <b>dosuń</b> szafkę jednym kliknięciem do najbliższej szafki lub ściany (w tył zostaje szczelina rzędu), a przy kilku zaznaczonych szafkach <b>wyrównaj</b> ich krawędzie (lewa, prawa, tyły, fronty, góra, dół) do klikniętej szafki albo <b>zsuń rząd bez przerw</b>. W meblu (grupie) kliknij szafkę, a potem Shift + klik dobierz kolejne szafki i blendy - polecenia obejmą wtedy tylko dobrane, a bez dobierania cały mebel. Strony liczą się tak, jak widać szafkę od frontu.</li>
        <li><b>Shift</b> w trakcie przeciągania - ruch tylko wzdłuż jednej osi.</li>
        <li><b>Alt</b> przy chwyceniu - przesuwanie w górę / w dół.</li>
        <li><b>R</b> - obrót zaznaczonej szafki o 90°.</li>
        <li>Dokładną pozycję i obrót wpisuje się w prawym panelu (sekcja Wymiary → Pozycja w przestrzeni).</li>
      </ul>
      <h4>Pasek widoku (prawy górny róg)</h4>
      <ul>
        <li><b>Przód / Góra / Lewa / Prawa / 3D</b> - szybkie widoki kamery na cały projekt; <b>Zaznaczone</b> przybliża do zaznaczonych szafek.</li>
        <li><b>Tylko ta szafka</b> - ogląda zaznaczoną szafkę osobno: reszta mebli, blaty i pokój znikają, widok można obracać lewym przyciskiem, a przeciąganie, strzałki i <b>R</b> nie działają, więc niczego nie da się przypadkiem przestawić. Kilka szafek dobranych Shift + klik pokazuje się razem; wybór innej na liście po lewej przełącza podgląd. Właściwości w prawym panelu zmienia się jak zwykle. <b>Wróć do całości</b> albo <b>Esc</b> przywraca widok projektu.</li>
        <li><b>Przezroczysty / Realistyczny</b> - szkic z widocznymi wierceniami albo pełne bryły.</li>
        <li><b>Kolory: rzeczywiste / materiały</b> - kolor dekoru i lakieru (RAL / NCS) albo każdy materiał projektu w innym, wyraźnym kolorze. Legenda w lewym dolnym rogu pokazuje, który kolor to który materiał; kliknięcie pozycji podświetla elementy z tego materiału (ponowne pokazuje wszystko), a pole „Zamień w całym projekcie na” pod nią podmienia ten dekor / materiał wszędzie, gdzie występuje.</li>
        <li><b>Struktura dekoru</b> - w widoku realistycznym (kolory rzeczywiste) płyty z dekorem drewnianym mają słoje, a kamienne i betonowe fakturę: decyduje kod Egger (H = drewno, F = kamień) albo nazwa („dąb”, „orzech”, „beton”…). Biele, kolory jednolite i lakier zostają gładkie. Blat bierze kolor i strukturę z dekoru „Blat” wpisanego w pasku materiałów w Produkcji (bez dekoru jest drewniany). Słoje biegną pionowo na frontach i bokach, a na wieńcach i półkach wzdłuż dłuższego wymiaru. Pod podświetloną pozycją legendy „Wgraj zdjęcie” zastępuje tę strukturę zdjęciem próbki dekoru - wpisz rzeczywistą szerokość tego, co widać na zdjęciu, i kierunek słojów. Zdjęcie zapisuje się w chmurze (wymaga zalogowania) i działa we wszystkich projektach z tym dekorem.</li>
        <li><b>Ukryj fronty zewn.</b>, <b>Ukryj boki</b>, <b>Ukryj blendy</b>, <b>Ukryj blaty</b> - osobne przełączniki widoczności.</li>
        <li><b>Ukryj nazwy</b> - etykiety z nazwami nad szafkami.</li>
        <li><b>Wnętrze 2D</b> - edytor wnętrza zaznaczonej szafki (widok od frontu).</li>
        <li><b>Miarka</b> - kliknij dwa punkty, żeby zmierzyć odległość; przyciąga do narożników płyt.</li>
        <li><b>Wymiary</b> - łańcuchy wymiarów wzdłuż ścian jak na rysunku technicznym (szafki stojące przy podłodze, osobno wiszące i nadstawki, z wymiarem całkowitym), wysokości przy końcu ściany (cokół, korpusy, sufit) oraz wymiary zaznaczonej szafki (niebieskie) i jej odległości do sąsiadów lub ściany (pomarańczowe).</li>
      </ul>
      <h4>Grupy</h4>
      <p>Kilka zaznaczonych szafek (Shift + klik) można połączyć przyciskiem <b>Połącz zaznaczone w grupę</b>
      w prawym panelu - wtedy zaznaczają się i przesuwają razem (np. słupek z nadstawką).
      Przy łączeniu podajesz <b>nazwę grupy</b> (np. „Szafa przy łóżku”) - pod nią formatki są na liście, w SAS i w planie
      rozkroju; zmienisz ją w polu „Nazwa grupy” w sekcji Grupowanie. <b>Rozbij grupę</b> je rozdziela. Kliknięcie szafki z grupy zaznacza całą grupę, ale prawy panel zmienia tylko klikniętą szafkę; Shift albo Ctrl + klik w kolejne szafki tej samej grupy dobiera je do wspólnej zmiany (ponowny klik zdejmuje) - dobrane są podświetlone jak aktywna, a panel pokazuje, ilu szafek dotyczy. Tak samo (Shift albo Ctrl + klik, w lewym panelu lub w 3D) zaznaczasz razem
      z szafkami blendy, boki dokładane i panele poziome - po połączeniu przesuwają się razem z szafkami, a na liście
      formatek i w SAS idą pod tym samym meblem. Grupę mogą tworzyć też same panele (np. panele na ścianę) - nazwa
      mebla to wtedy wspólny początek ich nazw. Klik w element grupy zaznacza całą grupę, a przeciągnięcie
      dowolnego elementu przesuwa całą grupę.</p>`,
  },
  {
    id: "wlasciwosci",
    title: "Właściwości szafki",
    icon: "adjustments",
    body: `
      <p>Prawy panel pokazuje zaznaczoną szafkę. Na górze karta <b>Informacje o szafce</b>
      (wymiary korpusu i wnętrza, drzwi z zawiasami, szuflady, półki), niżej zwijane sekcje:</p>
      <ul>
        <li><b>Wymiary</b> - szerokość, wysokość, głębokość, pozycja i obrót. Tu też przyciski
        <b>Zmień podział rzędu</b> i <b>Zmień podział kuchni L/U</b>. Szafkę z półką stałą albo przegrodą
        na całe wnętrze można rozciąć na dwa osobne korpusy przyciskiem <b>Podziel na korpusy…</b>:
        wnętrze przechodzi na właściwą stronę, a dla każdych drzwi obejmujących cięcie wybierasz, czy każdy
        korpus dostaje własne, czy zostają w jednym i zasłaniają oba.</li>
        <li><b>Front</b> - nakładane / wpuszczane, luzy, szczelina, materiał frontu.
          <b>Luzy automatyczne (wg sąsiadów)</b> - włączone w nowych szafkach: luz każdej krawędzi liczy się z tego,
          co przy niej stoi. Boki: szafka obok, ściana albo pusto 1,5 mm, blenda albo bok dokładany 3 mm, zmywarka
          0,5 mm. Góra: szafka wyżej albo blenda 3 mm, blat albo sufit 5 mm, pusto 1,5 mm. Szafka otwarta wysunięta do lica frontów liczy się jak blenda (3 mm z boku, nad i pod frontem); front szafki
          stojącej nad albo pod otwartą idzie bokiem równo z jej krawędzią (0), a 3 mm bierze front szafki obok. Dół: cokół w licu frontów
          3 mm, cokół cofnięty albo szafka niżej 0, panel poziomy pod szafką - front schodzi o grubość panelu + 12 mm.
          Front, który przy tych luzach wyszedłby z ułamkiem milimetra (np. blenda 3 + szafka obok 1,5), jest zaokrąglany w dół,
          a reszta trafia do luzu przy blendzie, boku dokładanym, blacie, suficie albo wolnej krawędzi (np. 3,5 mm przy blendzie) -
          szczeliny między frontami zostają bez zmian. Tak samo dwoje drzwi i szuflady o równym podziale wychodzą równe i w pełnych
          milimetrach: reszta idzie do tego luzu (np. 6 mm pod blatem zamiast 5), a gdy takiej krawędzi nie ma - do środkowej
          szczeliny dwojga drzwi (4 mm zamiast 3) albo po 1 mm na dolne szuflady. Gdy mimo to front wychodzi z ułamkiem, pod luzami pojawia się podpowiedź, o ile zmienić który luz, żeby
          wyszedł w pełnych milimetrach. Panel pokazuje wynik z powodem; wyjątek wpisz w „Ręczne nadpisanie” (puste pole = Auto). Po odznaczeniu
          wracają cztery pola luzów wpisywane ręcznie - tak działają szafki ze starszych projektów.</li>
        <li><b>Szuflady</b> - system szuflad (Blum, GTV, MOVENTO) i ustawienia każdej szuflady
        (wysokość boku, długość prowadnicy NL, szuflada wewnętrzna). Przy każdej szufladzie wybór
        <b>zewnętrzna</b> (front na korpusie) albo <b>wewnętrzna</b> (front w korpusie) - dla wewnętrznej luz z boków,
        luz góra/dół i odstęp między szufladami (MOVENTO: domyślnie 3 / 3 / 30 mm na chwyt); zmiana obejmuje wszystkie
        szuflady z tej samej wnęki. „Skrzynki szuflad z płyty korpusu” (MOVENTO) - skrzynki i fronty szuflad wewnętrznych
        w dekorze korpusu tej szafki.</li>
        <li><b>Konstrukcja</b> - dekor korpusu (na listach dekor jest raz, bez grubości; po wybraniu aplikacja pyta o grubość, gdy jest kilka do wyboru, a jedyną dopisuje sama - tak we wszystkich polach wyboru płyty; grubość płyty bierze się z nazwy, np. „18mm” - tak samo grubość frontów z nazwy ich materiału, a „Korpus” w pasku materiałów w Produkcji ustawia grubość płyty całego projektu; pole grubości dla całego projektu pojawia się tylko przy szafce bez grubości w dekorze), łączenie boków i wieńców, wieniec górny pełny albo trawersy, wieniec dolny cofnięty od przodu (np. szufladki pod blatem biurka z chwytem od spodu), plecy (nakładane / w nucie / wpuszczane - płyta np. 18 mm między bokami, za wieńcami, na całą wysokość, np. do części otwartych; „Cofnięcie od tyłu boków” zostawia szczelinę między plecami a ścianą, wieńce i półki są wtedy płytsze; grubość pleców wpuszczanych bierze się z dekoru korpusu, np. 19 mm). „Materiał pleców HDF” wybiera kolor HDF tej szafki (np. HU1506 kaszmir do U702) - osobna pozycja w kosztorysie i rozkroju. „Listwa usztywniająca pod długimi półkami” (domyślnie włączona, półki dłuższe niż 800 mm) dodaje pod półką stałą i ruchomą, przy tylnej krawędzi, listwę z płyty korpusu na sztorc (profil L, domyślnie 50 mm) - jest na liście formatek i w 3D; przyklej ją i przykręć co ok. 150 mm.</li>
        <li><b>Nóżki</b> - wysokość nóżek i cokół; „Boki do podłogi” (lewy / prawy / oba) przedłuża bok o wysokość nóżek do samej podłogi (np. widoczny bok regału), cokół kończy się wtedy na boku.</li>
        <li><b>Zawiasy</b> - położenie skrajnych zawiasów, ich liczba, a pod „Przesuń pojedyncze zawiasy” ręczna pozycja każdego z nich.</li>
        <li><b>Narożnik</b> - szafka ślepa i okucia narożne.</li>
      </ul>
      <p class="help-note">Kropka przy nazwie sekcji oznacza, że ta szafka ma własne ustawienia,
      inne niż domyślne dla projektu.</p>`,
  },
  {
    id: "wnetrze",
    title: "Wnętrze 2D - półki, przegrody, fronty",
    icon: "layout-list",
    body: `
      <p>Przycisk <b>Wnętrze 2D</b> pokazuje zaznaczoną szafkę od frontu. Kliknij wnękę, żeby
      zobaczyć pasek akcji:</p>
      <ul>
        <li><b>Podziel poziomo</b> (półka) / <b>Podziel pionowo</b> (przegroda).</li>
        <li><b>Drzwi - zawias z lewej / z prawej</b>, <b>Drzwi L/P</b> (para drzwi),
        <b>Szuflady zewn.</b>, <b>Szuflady wewn.</b> - obsadzenie wnęki frontem.</li>
        <li><b>Klapa do góry</b> - front uchylny z zawiasami u góry (bez sprężyny) i podnośnikiem Blum AVENTOS HK-XS
        TIP-ON; siłownik dobierany ze współczynnika mocy (wysokość frontu × masa). Istniejące drzwi zmienia przycisk
        <b>Zamień na klapę</b>.</li>
        <li><b>Półki równo</b> - rozmieszcza podaną liczbę półek ruchomych.</li>
        <li><b>Usuń front</b> - wnęka zostaje pusta.</li>
      </ul>
      <p>Kliknięcie dzielnika (półki / przegrody) pozwala go <b>przeciągnąć</b>, zmienić na
      <b>ruchomą / konstrukcyjną</b>, ustawić mocowanie na kołek + wkręt, <b>wyrównać do innej
      szafki</b> albo <b>usunąć podział</b>. Wymiary przy krawędziach są klikalne - wpisz
      dokładną wartość.</p>
      <p><b>Shift + klik</b> zaznacza kilka sąsiednich wnęk, a <b>Scal</b> łączy je w jedną.
      Kółko myszy przybliża, przeciąganie tła przesuwa widok.</p>
      <p class="help-note">Podział frontów wpisuje się jak proporcje: <code>1:1:1</code> (równo),
      <code>1:2</code>, albo mieszanie z wymiarem w mm, np. <code>3fr:100</code>.</p>`,
  },
  {
    id: "boki",
    title: "Boki dokładane i blendy",
    icon: "layout-board",
    body: `
      <p><b>Bok dokładany</b> to samodzielna płyta w dekorze frontów (np. zakończenie zabudowy).
      <b>Blenda</b> to listwa maskująca między szafką a ścianą albo w narożniku - czoło z
      dekoru frontów i kołnierz mocujący (wybierasz, z której strony). <b>Dekor listwy mocującej</b>
      ustaw jak korpus szafki, do której blenda jest przykręcona - listwa trafi do formatek w tym dekorze.</p>
      <p><b>Zmywarka 45 / Zmywarka 60</b> (przyciski pod listą szafek) - zmywarka do zabudowy bez korpusu:
      front w materiale frontów (wysokość jak fronty szafek obok, szerokość mniejsza o 5 mm), <b>wieniec nad zmywarką</b> z płyty
      korpusu pod blatem (można wyłączyć) i cokół, który łączy się z cokołem szafek obok; blat idzie nad nią
      bez przerwy. Zaznacz najpierw szafkę dolną obok wnęki - zmywarka stanie zaraz za nią i weźmie z niej
      wysokość, głębokość, nóżki, dekor korpusu i materiał frontu.</p>
      <p>Bok dokładany szerszy niż wysoki (np. blat biurka, półka na ścianie) liczy się na liście formatek jako <b>Płyta pozioma</b> szerokość × głębokość.</p>
      <p>Dodaje się je z menu <b>Dodaj</b> w lewym panelu. Przy przeciąganiu przyciągają się
      do boków szafek i do ścian, a nachodzące na szafkę same się z niej wysuwają. Materiał
      wybiera się z cennika materiałów frontów.</p>`,
  },
  {
    id: "rozmieszczanie",
    title: "Rozmieszczanie na ścianie, kuchnia L/U",
    icon: "layout-columns",
    body: `
      <p><b>Rozmieść szafki (ściana / L / U)</b> wypełnia wolne miejsce na ścianie jednym rzędem
      (dolne, wiszące albo słupki). Program sam omija inne szafki, otwory i strefę przed
      drzwiami. Sposoby podziału:</p>
      <ul>
        <li><b>Szerokości katalogowe</b> - typowe szerokości z najmniejszą resztą.</li>
        <li><b>Równy podział</b> - N szafek tej samej szerokości.</li>
        <li><b>Stałe + reszta</b> - np. <code>600, 800, *, *</code> (gwiazdka dzieli resztę).</li>
        <li><b>Proporcje</b> - jak przy frontach, np. <code>1:2:1</code>.</li>
      </ul>
      <p>Reszta może trafić na blendę albo zostać rozdzielona na szafki. Można ustawić odsunięcie
      szafek od ściany (szczelina na instalacje), odstęp od otworów i strefę przed drzwiami.</p>
      <p>Tryb <b>Kuchnia L/U</b> układa szafki na kilku ścianach naraz, zaczynając od narożników
      (szafka narożna L, szafka ślepa albo martwy narożnik z blendą).</p>
      <p>Istniejący rząd albo kuchnię zmienia się przyciskami <b>Zmień podział rzędu</b> /
      <b>Zmień podział kuchni L/U</b> w prawym panelu - szafki zachowują swoje wnętrza.</p>`,
  },
  {
    id: "specjalne",
    title: "Szafka narożna, ślepa i pod skos",
    icon: "corner-up-right",
    body: `
      <ul>
        <li><b>Szafka narożna L</b> - przycisk <b>Konfiguruj szafkę narożną</b> w prawym panelu:
        głębokości ramion, wycięcie, fronty w rogu (dwa osobne albo łamany), plecy, półki narożne
        w kształcie L i wnętrze każdego ramienia.</li>
        <li><b>Szafka ślepa</b> - zwykła szafka z włączoną opcją w sekcji <b>Narożnik</b>: strona
        ślepa, szerokość drzwi, sposób mocowania drzwi (listwa, zaślepka, bok) i okucie narożne.</li>
        <li><b>Szafka pod skos</b> - wymiary wysokiej i niskiej strony; wnętrze dzieli się jak w
        zwykłej szafce, a skos przycina półki i fronty. Rysunki cięć skosu są w prawym panelu. W sekcji
        Wymiary <b>Łączenie korpusu</b>: kołek + wkręt albo Lamello Tenso / Clamex (rowki frezarką Zeta P2,
        bez wkrętów na wierzchu skosu) - rysunki nawiertów, instrukcja montażu i okucia liczą się wg wyboru.</li>
      </ul>`,
  },
  {
    id: "produkcja",
    title: "Produkcja i raporty",
    icon: "list-details",
    body: `
      <p>Tryb <b>Produkcja</b> (albo przycisk <b>Produkcja i raporty</b>) otwiera hub z sekcjami:</p>
      <ul>
        <li><b>Formatki</b> - w widoku „wg szafki” szafki są zwijane i zebrane w meble (grupy): kliknij nagłówek, żeby
          rozwinąć, użyj „Szukaj szafki”, „Rozwiń wszystko” albo „Zwiń wszystko”. Zbiorcza lista formatek z okleiną (kliknij krawędź ikonki, żeby ją
        przełączyć; środek ikonki = dookoła / brak) i eksport CSV; w tym samym oknie „Zapisz plik FC2” - plik importu FC2 (symbole materiałów i okleiny wpisujesz raz, zapamiętują się w projekcie), a „Kopiuj do SAS” - te same formatki
        w układzie eSAS do schowka: w zamówieniu SAS „Import danych” → „Wklej ze schowka” → „Importuj” (symbole płyt eSAS biorą się z dekorów projektu,
        formatki idą bez oklejania; „Struktura” zaznacz dla płyt z usłojeniem). Pod przyciskami kategorii są pola „Materiał” - odznaczone płyty znikają z tabeli i nie trafiają do CSV, FC2 ani schowka SAS (przy jednym wybranym materiale jest on w nazwie pliku). Na górze okna lista grup (grupy, „Bez grupy” - szafki i boki niepołączone, „Elementy zbiorcze” - cokół, blaty) - odznaczone nie idą
        do tabeli ani do eksportu (wybór zapamiętuje się w projekcie). Mebel wstawiony z pliku to jedna grupa, każdy mebel dostaje numer (M1, M2…), opis formatki w FC2/SAS
        zaczyna się od numeru (np. „M1 Bok”; pełne nazwy w „Legendzie mebli” nad tabelą - kopiuj / drukuj), a „Łącz jednakowe formatki z różnych mebli” (nad tabelą, domyślnie włączone) daje jeden wiersz z opisem „M1+M2 Bok” (gdy numery się nie mieszczą, lista kończy się „+..”); po odznaczeniu formatki sumują się tylko w obrębie mebla.</li>
      <li>„Zamówienie CECH (PDF)” (w tym samym oknie) wypełnia formularz hurtowni CECH formatkami z tabeli: wysokość = długość formatki
        (wzdłuż słojów), kratki oklejania wg ustawień krawędzi albo „Bez oklejania”. Każda grubość płyty to osobny plik, najwyżej 100 pozycji
        w pliku. Dane firmy zapamiętuje przeglądarka. Aplikacja niczego nie wysyła - plik załączasz sam.</li>
        <li><b>Rozkrój i etykiety</b> - plan rozkroju na arkusze, etykiety do druku. Nad wynikiem ten sam wybór grup co w eksporcie formatek.</li>
        <li><b>Rysunki 2D</b> - rysunki formatek z wierceniami (przycisk „Drukuj… (A4)” otwiera listę formatek - boki, przegrody, wieńce, fronty z nawiertami zawiasów i szuflad - zaznaczone drukują się razem, każda na swoich kartkach; nad rysunkiem nazwa formatki jak w SAS, np. „M1 Bok (L/P)”, wieńce i półki stałe klikalne, „Cała grupa” pokazuje wszystkie szafki grupy). Przycisk „Arkusze nawierceń mebli” - wszystkie formatki z otworami z wybranych grup (też fronty z puszkami zawiasów), każda na kartce A4 na całą stronę, jednakowe razem z napisem „do nawiercenia: N szt.”, na początku legenda mebli i spis.</li>
        <li><b>Szuflady</b> - zestawienie wszystkich szuflad do składania (system, wysokość, NL, światło wnęki, front, dno i tył, czoła szuflad wewnętrznych MERIVOBOX z docinaniem profili), karta składania do druku i rysunki skrzynek drewnianych (MOVENTO) z otworami łączników.</li>
        <li><b>Instrukcje montażu</b> - kolejność składania i rysunki każdej szafki. Po zaznaczeniu
        „Wiercę na stole RC System” dochodzi karta wiercenia: która krawędź do pinów, otwór bazowy z pinem
        i ustawienie wiertarek dla każdego zestawu łączników - z numerem pinu i stroną szyny (np. „pin 7 po prawej”,
        „od zera prawej listwy, bez pinu”). Przód formatki zawsze do zderzaka przedniej wiertarki (37 mm). Program
        zna listwę: pin n opiera wiertarkę 16·n mm od zera, pin ma Ø5 mm, od pinu do wiertła jest 37 mm, a między
        zerami listew 667 mm (z pomiaru: przednia pin 3, formatka 510 mm, tylna pin 7 → 470 mm). Środkowe łączniki
        wierci tylna wiertarka przesunięta do przodu, przednią stroną do pinu (bok 510 mm: 245/277 mm, pin 16 po
        lewej). Dla głębokich formatek program sam schodzi z przednią wiertarką na niższy pin; stół przyjmuje
        formatki do 650 mm. Wpisz pin, na którym zwykle pracujesz, w „Pin przedniej wiertarki przy pracy”
        (0 = do zera listwy bez pinu), a stronę stołu w „Przednia wiertarka stoi”. Numery pinów są też na
        rysunkach boków (rysunek 2D i instrukcja): nad każdym zestawem łączników np. „pin 3 L”, „pin 16 L”, „pin 7 P”
        (L / P - lewa / prawa strona szyny).</li>
        <li><b>Rzuty ścian</b> - widok każdej ściany z szafkami i otworami.</li>
        <li><b>Blaty</b> - odcinki blatów i łączenia w narożnikach.</li>
        <li><b>Okucia i okleina</b> - lista zakupów (nóżki, łączniki, komplety szuflad, zawiasy, okleina w mb) z odpowiednikiem
        w sklepie SAS, ceną i stanem magazynu. <b>Do koszyka SAS</b> kopiuje listę; na stronie panelu SAS kliknij zakładkę
        „Do koszyka SAS” (przeciągnij ją raz na pasek zakładek z tej sekcji) - pozycje trafią do koszyka, zamówienie składasz sam.
        Obok jest odpowiednik w Hebanie z ceną, a <b>CSV do koszyka Heban</b> zapisuje plik do importu w panelu Hebanu.</li>
        <li><b>Kontrola projektu</b> - kolizje, szafki poza pokojem, za szerokie drzwi i półki,
        za długie prowadnice, formatki większe niż płyta, problemy w narożnikach, kolor lakieru NCS spoza wzornika, nierówna szczelina między frontami
        szafek postawionych na sobie (np. 5 mm luzu u góry zamiast 3 mm szczeliny).</li>
      </ul>
      <p class="help-note">Przed wysłaniem zlecenia zawsze zajrzyj do <b>Kontroli projektu</b>.</p>`,
  },
  {
    id: "wycena",
    title: "Kosztorys i oferta",
    icon: "calculator",
    body: `
      <p>Tryb <b>Wycena</b> otwiera <b>Kosztorys</b>: ceny płyt (zł/m²), cennik materiałów frontów,
      cięcie formatek, ceny okuć, robocizna, lakiernia, montaż, transport, narzut na materiały,
      marża na pracę, rabat i VAT. Wszystko liczy się na bieżąco i zapisuje w projekcie.</p>
      <p>Przy materiale frontu pole <b>Kolor (RAL / NCS)</b> podpowiada całą paletę RAL Classic (nazwy po polsku
      i angielsku) i cały wzornik NCS 1950. Kod NCS spoza wzornika albo nieistniejący dostaje ostrzeżenie -
      lakiernia może nie mieć na niego receptury.</p>
      <p>Układ: na górze pasek z sumą (koszty, netto, brutto) - zostaje widoczny przy przewijaniu. Pod nim przycisk
      <b>Dobierz ceny z hurtowni</b> i <b>Cenniki i katalogi</b> (wgrywanie katalogów SAS / Heban i baza cen). Dalej zwijane
      sekcje z sumą w nagłówku: Płyty i cięcie, Okucia i akcesoria (w grupach: szuflady, zawiasy i podnośniki, nóżki / złącza /
      drążki, okleina, inne), Robocizna, Marża i VAT. Kolumna <b>Źródło</b> mówi, skąd jest cena: SAS, Heban, ręcznie albo
      „brak ceny”. Wiersz <b>Cięcie formatek</b>: stawka ręczna (zł/szt.) albo wg hurtowni - SAS za metr bieżący z rozkroju
      (PREMIUM, czyli PerfectSense / „PM/”, drożej, z okleinowaniem; opcjonalnie paleta) albo Heban za formatkę; <b>express</b> ×1,5.
      Przy SAS / Heban płyty liczą się w <b>pełnych arkuszach</b> z rozkroju (jak w hurtowni, razem z odpadem), a nie po powierzchni formatek. Pod wierszem jest porównanie obu hurtowni. Materiały lakierowane z tym samym kolorem na tej samej płycie są w jednym wierszu (cena z niego dotyczy wszystkich), a w „Robocizna, lakiernia” jest tabela „Lakier wg koloru” (m² jednej strony). Ołówek na końcu każdego wiersza - płyty, frontu i okucia - działa tak samo: rozwija
      „Szukaj w bazie SAS”, „Szukaj w bazie Heban” i ceny tej pozycji w obu hurtowniach (kliknięcie wpisuje cenę). Wiersze
      „Front: …” to materiały frontów z cennika frontów; dodatkowy przycisk ⚙ przy nich pokazuje nazwę materiału, kolor
      RAL / NCS, płytę formatek i przypisanie do frontów dolnych / górnych. Dobór cen wycenia front płytą z nazwy (np. „H1386 ST40 18mm”) albo z pola „Płyta formatek”; front
      lakierowany to sama płyta MDF (W908), a lakierowanie liczysz w „Lakierni”.</p>
      <p>Pole <b>Szukaj w bazie SAS</b> (pod ołówkiem przy płycie i okuciu) przeszukuje cały asortyment SAS. Wpisz słowa
      w dowolnej kolejności, np. „biała 16” (indeks i fragmenty nazwy; odmiana i polskie znaki nie mają znaczenia),
      i wybierz pozycję z listy myszą albo strzałkami i Enter - program wstawia cenę po Twoim rabacie, brutto. Przy płytach liczy cenę za m² z ceny arkusza.</p>
      <p><b>Dobierz ceny z hurtowni</b> (nad tabelą płyt) wpisuje ceny za jednym kliknięciem. Płyty bierze z hurtowni, która ma
      dany dekor: Egger, Woodeco i Kronospan z SAS, Swiss Krono z Hebanu (gdy tam go nie ma - z drugiej hurtowni; dekor bez
      producenta - z tańszej). Dopasowuje kod dekoru, grubość, strukturę i rodzaj płyty (HDF / MDF), pomija II gatunek, płyty
      trudnopalne i wilgocioodporne, PerfectSense (chyba że dekor je ma w nazwie), blaty i laminaty. Płyta, której nie ma w
      żadnej hurtowni, zostaje bez zmian. Okucia i akcesoria bierze wszystkie z jednej hurtowni - wybierz „wszystkie z SAS” albo
      „wszystkie z Hebanu”. Na koniec pokazuje, czego nie znalazł. Pozycja wybrana wcześniej polem wyszukiwania zostaje
      (dostaje tylko aktualną cenę).</p>
      <p><b>Wgraj katalog Heban</b> zapisuje w chmurze cennik hurtowni Heban (plik hebanCatalog.json ze skryptu
      scripts/heban) - ceny kontrahenta brutto, płyty w zł/m². Obok przycisku widać, ile pozycji ma katalog i z jakiego dnia.
      Pole <b>Szukaj w bazie Heban</b> pod płytą i okuciem działa jak pole SAS (płyty Hebanu mają cenę wprost za m²).
      Szufladę MERIVOBOX z Hebanu program liczy z części (boki, prowadnica,
      mocowania frontu, zaślepki, uchwyt ścianki tylnej, przy wysokości E reling albo Boxcap), bo Heban nie ma gotowych zestawów.
      Pod każdym okuciem widać cenę z SAS i z Hebanu - tańsza jest pogrubiona, kliknięcie wpisuje ją do pola.</p>
      <p><b>Szuflady Blum</b> (wiersz nad tabelą okuć): kolor (jedwabiście biały / szary indium / antracyt), udźwig prowadnic
      40 lub 70 kg, wysokość E z relingiem albo z Boxcap i mocowanie frontu na wkręty albo Inserta. Domyślnie: biały, 40 kg,
      reling, wkręty. Dotyczy doboru z obu hurtowni i koszyka SAS; przy zmianie komplety z ceną dobraną automatycznie
      dostają cenę dla nowych opcji, cena wpisana ręcznie zostaje.</p>
      <p><b>Baza cen</b> (przyciski na górze kosztorysu) zapamiętuje ceny z jednego projektu, żeby
      nałożyć je na kolejny bez przepisywania.</p>
      <p>Przycisk <b>Cennik</b> na górnym pasku otwiera szybki cennik SAS i Heban, wygodny też na telefonie.
      <b>Wyszukiwarka</b> szuka w obu katalogach po kilku słowach w dowolnej kolejności (kod, dekor, grubość), z filtrami
      hurtowni i typu; dotknięcie pozycji pokazuje kod, cenę za m² i arkusz, stan magazynu SAS i przelicznik arkuszy na m²
      dla płyt Hebanu. Zakładka <b>Szuflady Blum</b> wycenia komplet MERIVOBOX z obu hurtowni (też z szybkiego wpisu, np.
      „merivobox 500 E boxcap biały x6”) i daje CSV do koszyka SAS i Heban. Dane są z katalogów wgranych w Kosztorysie,
      więc cennik pokazuje je tylko po zalogowaniu; zamówienia składasz sam w hurtowni.</p>
      <p>Karta <b>Oferta dla klienta</b> drukuje ofertę z zakresem, ceną i (opcjonalnie) zdjęciem
      bieżącego widoku 3D - bez kosztów i marży.</p>`,
  },
  {
    id: "zapis",
    title: "Zapis, chmura i historia",
    icon: "device-floppy",
    body: `
      <ul>
        <li><b>Zaloguj</b> kontem Google z listy dozwolonych - bez tego chmura i import AI są niedostępne.</li>
        <li><b>Zapisz projekt</b> - pierwszy zapis pyta o nazwę. Przy wczytanym projekcie: nadpisz
        albo zapisz jako nowy (pod istniejącą nazwą program zapyta o nadpisanie).</li>
        <li><b>Autozapis</b> co 2 minuty, gdy projekt ma już nazwę i coś się zmieniło.</li>
        <li><b>Wczytaj projekt</b> - projekty w chmurze w zakładkach <b>Robocze</b> / <b>Do wyceny</b> / <b>Zakończone</b> (archiwum), od ostatnio zapisanych, z wyszukiwarką (szuka we wszystkich zakładkach). Status zmienia się listą przy projekcie; skończonych projektów nie trzeba usuwać - wystarczy oznaczyć je jako Zakończone.</li>
        <li><b>Historia</b> - poprzednie wersje projektu; każdą można przywrócić (bieżący stan trafia do historii, więc to też da się cofnąć).</li>
        <li><b>Kopia lokalna</b> - niezapisana praca jest trzymana w przeglądarce; po ponownym otwarciu program zaproponuje jej przywrócenie.</li>
      </ul>`,
  },
  {
    id: "skroty",
    title: "Skróty klawiszowe",
    icon: "keyboard",
    body: `
      <table class="help-keys">
        <tr><td><kbd>Ctrl</kbd> + <kbd>Z</kbd></td><td>Cofnij</td></tr>
        <tr><td><kbd>Ctrl</kbd> + <kbd>Y</kbd> / <kbd>Ctrl</kbd> + <kbd>Shift</kbd> + <kbd>Z</kbd></td><td>Ponów</td></tr>
        <tr><td><kbd>R</kbd></td><td>Obrót zaznaczonej szafki o 90°</td></tr>
        <tr><td><kbd>Shift</kbd> + klik</td><td>Zaznaczanie kilku szafek / kilku wnęk w Wnętrzu 2D</td></tr>
        <tr><td><kbd>Shift</kbd> przy przeciąganiu</td><td>Ruch tylko wzdłuż jednej osi</td></tr>
        <tr><td><kbd>Alt</kbd> przy chwyceniu</td><td>Przesuwanie szafki w górę / w dół</td></tr>
        <tr><td><kbd>Ctrl</kbd> przy przeciąganiu</td><td>Bez przyciągania</td></tr>
        <tr><td><kbd>Esc</kbd> przy przeciąganiu</td><td>Anuluj ruch</td></tr>
        <tr><td>Strzałki / <kbd>Shift</kbd> + strzałki</td><td>Przesuń zaznaczone szafki o 1 mm / 10 mm</td></tr>
        <tr><td><kbd>PageUp</kbd> / <kbd>PageDown</kbd></td><td>Zaznaczone szafki w górę / w dół</td></tr>
        <tr><td><kbd>Esc</kbd></td><td>Zamyka okno na wierzchu</td></tr>
        <tr><td><kbd>F1</kbd></td><td>Ta instrukcja</td></tr>
      </table>
      <p class="help-note">Skróty nie działają, gdy kursor jest w polu tekstowym albo otwarte jest okno.</p>`,
  },
];
