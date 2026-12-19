-- Obszar działania agencji: całe województwo ("woj. opolskie") i "Cała Polska".
--
-- Obszary są tekstem w miejscowosci_agencji.miejscowosc. Do tej pory baza
-- porównywała je z miastem leada tylko 1:1, więc biuro z całym województwem
-- nie dostałoby żadnego leada. Dopasowanie po mieście działa jak dotąd.
-- Zapis obszarów w panelu: js/obszar-dzialania.js.

begin;

-- Miasta z TERYT (dane/miejscowosci_polska.json) z województwem.
create table if not exists public.miasta_wojewodztwa (
  nazwa text not null,
  wojewodztwo text not null,
  primary key (nazwa, wojewodztwo)
);

-- Bez polityk: tabelę czytają tylko funkcje SECURITY DEFINER.
alter table public.miasta_wojewodztwa enable row level security;
revoke all on table public.miasta_wojewodztwa from anon, authenticated;

insert into public.miasta_wojewodztwa (nazwa, wojewodztwo) values
  ('Aleksandrów Kujawski', 'kujawsko-pomorskie'),
  ('Aleksandrów Łódzki', 'łódzkie'),
  ('Alwernia', 'małopolskie'),
  ('Andrychów', 'małopolskie'),
  ('Annopol', 'lubelskie'),
  ('Augustów', 'podlaskie'),
  ('Babimost', 'lubuskie'),
  ('Baborów', 'opolskie'),
  ('Baranów Sandomierski', 'podkarpackie'),
  ('Barcin', 'kujawsko-pomorskie'),
  ('Barczewo', 'warmińsko-mazurskie'),
  ('Bardo', 'dolnośląskie'),
  ('Barlinek', 'zachodniopomorskie'),
  ('Bartoszyce', 'warmińsko-mazurskie'),
  ('Barwice', 'zachodniopomorskie'),
  ('Bełchatów', 'łódzkie'),
  ('Bełżyce', 'lubelskie'),
  ('Biała', 'opolskie'),
  ('Biała Piska', 'warmińsko-mazurskie'),
  ('Biała Podlaska', 'lubelskie'),
  ('Biała Rawska', 'łódzkie'),
  ('Białaczów', 'łódzkie'),
  ('Białobrzegi', 'mazowieckie'),
  ('Białogard', 'zachodniopomorskie'),
  ('Biały Bór', 'zachodniopomorskie'),
  ('Białystok', 'podlaskie'),
  ('Biecz', 'małopolskie'),
  ('Bielawa', 'dolnośląskie'),
  ('Bielsk Podlaski', 'podlaskie'),
  ('Bielsko-Biała', 'śląskie'),
  ('Bierutów', 'dolnośląskie'),
  ('Bieruń', 'śląskie'),
  ('Bieżuń', 'mazowieckie'),
  ('Bircza', 'podkarpackie'),
  ('Biskupiec', 'warmińsko-mazurskie'),
  ('Bisztynek', 'warmińsko-mazurskie'),
  ('Biłgoraj', 'lubelskie'),
  ('Blachownia', 'śląskie'),
  ('Bobolice', 'zachodniopomorskie'),
  ('Bobowa', 'małopolskie'),
  ('Bobrowniki', 'kujawsko-pomorskie'),
  ('Bochnia', 'małopolskie'),
  ('Bodzanów', 'mazowieckie'),
  ('Bodzentyn', 'świętokrzyskie'),
  ('Bogatynia', 'dolnośląskie'),
  ('Bogoria', 'świętokrzyskie'),
  ('Boguchwała', 'podkarpackie'),
  ('Boguszów-Gorce', 'dolnośląskie'),
  ('Bojanowo', 'wielkopolskie'),
  ('Bolesławiec', 'dolnośląskie'),
  ('Bolesławiec', 'łódzkie'),
  ('Bolimów', 'łódzkie'),
  ('Bolków', 'dolnośląskie'),
  ('Borek Wielkopolski', 'wielkopolskie'),
  ('Borne Sulinowo', 'zachodniopomorskie'),
  ('Branice', 'opolskie'),
  ('Braniewo', 'warmińsko-mazurskie'),
  ('Brańsk', 'podlaskie'),
  ('Brodnica', 'kujawsko-pomorskie'),
  ('Brody', 'lubuskie'),
  ('Brok', 'mazowieckie'),
  ('Brusy', 'pomorskie'),
  ('Brwinów', 'mazowieckie'),
  ('Brzeg', 'opolskie'),
  ('Brzeg Dolny', 'dolnośląskie'),
  ('Brzesko', 'małopolskie'),
  ('Brzeszcze', 'małopolskie'),
  ('Brzeziny', 'łódzkie'),
  ('Brześć Kujawski', 'kujawsko-pomorskie'),
  ('Brzostek', 'podkarpackie'),
  ('Brzozów', 'podkarpackie'),
  ('Budzyń', 'wielkopolskie'),
  ('Buk', 'wielkopolskie'),
  ('Bukowno', 'małopolskie'),
  ('Busko-Zdrój', 'świętokrzyskie'),
  ('Bychawa', 'lubelskie'),
  ('Byczyna', 'opolskie'),
  ('Bydgoszcz', 'kujawsko-pomorskie'),
  ('Bystrzyca Kłodzka', 'dolnośląskie'),
  ('Bytom', 'śląskie'),
  ('Bytom Odrzański', 'lubuskie'),
  ('Bytów', 'pomorskie'),
  ('Będzin', 'śląskie'),
  ('Błaszki', 'łódzkie'),
  ('Błażowa', 'podkarpackie'),
  ('Błonie', 'mazowieckie'),
  ('Cedynia', 'zachodniopomorskie'),
  ('Cegłów', 'mazowieckie'),
  ('Chełm', 'lubelskie'),
  ('Chełmek', 'małopolskie'),
  ('Chełmno', 'kujawsko-pomorskie'),
  ('Chełmża', 'kujawsko-pomorskie'),
  ('Chmielnik', 'świętokrzyskie'),
  ('Chocianów', 'dolnośląskie'),
  ('Chociwel', 'zachodniopomorskie'),
  ('Chocz', 'wielkopolskie'),
  ('Chodecz', 'kujawsko-pomorskie'),
  ('Chodzież', 'wielkopolskie'),
  ('Chojna', 'zachodniopomorskie'),
  ('Chojnice', 'pomorskie'),
  ('Chojnów', 'dolnośląskie'),
  ('Choroszcz', 'podlaskie'),
  ('Chorzele', 'mazowieckie'),
  ('Chorzów', 'śląskie'),
  ('Choszczno', 'zachodniopomorskie'),
  ('Chrzanów', 'małopolskie'),
  ('Chęciny', 'świętokrzyskie'),
  ('Ciechanowiec', 'podlaskie'),
  ('Ciechanów', 'mazowieckie'),
  ('Ciechocinek', 'kujawsko-pomorskie'),
  ('Ciepielów', 'mazowieckie'),
  ('Cieszanów', 'podkarpackie'),
  ('Cieszyn', 'śląskie'),
  ('Ciężkowice', 'małopolskie'),
  ('Cybinka', 'lubuskie'),
  ('Czaplinek', 'zachodniopomorskie'),
  ('Czarna Białostocka', 'podlaskie'),
  ('Czarna Woda', 'pomorskie'),
  ('Czarne', 'pomorskie'),
  ('Czarnków', 'wielkopolskie'),
  ('Czarny Dunajec', 'małopolskie'),
  ('Czchów', 'małopolskie'),
  ('Czechowice-Dziedzice', 'śląskie'),
  ('Czeladź', 'śląskie'),
  ('Czemierniki', 'lubelskie'),
  ('Czempiń', 'wielkopolskie'),
  ('Czerniejewo', 'wielkopolskie'),
  ('Czersk', 'pomorskie'),
  ('Czerwieńsk', 'lubuskie'),
  ('Czerwionka-Leszczyny', 'śląskie'),
  ('Czerwińsk nad Wisłą', 'mazowieckie'),
  ('Czyżew', 'podlaskie'),
  ('Częstochowa', 'śląskie'),
  ('Człopa', 'zachodniopomorskie'),
  ('Człuchów', 'pomorskie'),
  ('Daleszyce', 'świętokrzyskie'),
  ('Darłowo', 'zachodniopomorskie'),
  ('Debrzno', 'pomorskie'),
  ('Dobczyce', 'małopolskie'),
  ('Dobiegniew', 'lubuskie'),
  ('Dobra', 'wielkopolskie'),
  ('Dobra', 'zachodniopomorskie'),
  ('Dobre', 'mazowieckie'),
  ('Dobre Miasto', 'warmińsko-mazurskie'),
  ('Dobrodzień', 'opolskie'),
  ('Dobrzany', 'zachodniopomorskie'),
  ('Dobrzyca', 'wielkopolskie'),
  ('Dobrzyń nad Wisłą', 'kujawsko-pomorskie'),
  ('Dolsk', 'wielkopolskie'),
  ('Drawno', 'zachodniopomorskie'),
  ('Drawsko Pomorskie', 'zachodniopomorskie'),
  ('Drezdenko', 'lubuskie'),
  ('Drobin', 'mazowieckie'),
  ('Drohiczyn', 'podlaskie'),
  ('Drzewica', 'łódzkie'),
  ('Dubiecko', 'podkarpackie'),
  ('Dukla', 'podkarpackie'),
  ('Duszniki-Zdrój', 'dolnośląskie'),
  ('Dynów', 'podkarpackie'),
  ('Działdowo', 'warmińsko-mazurskie'),
  ('Działoszyce', 'świętokrzyskie'),
  ('Działoszyn', 'łódzkie'),
  ('Dzierzgoń', 'pomorskie'),
  ('Dzierżoniów', 'dolnośląskie'),
  ('Dziwnów', 'zachodniopomorskie'),
  ('Dąbie', 'wielkopolskie'),
  ('Dąbrowa Białostocka', 'podlaskie'),
  ('Dąbrowa Górnicza', 'śląskie'),
  ('Dąbrowa Tarnowska', 'małopolskie'),
  ('Dąbrowice', 'łódzkie'),
  ('Dębica', 'podkarpackie'),
  ('Dęblin', 'lubelskie'),
  ('Dębno', 'zachodniopomorskie'),
  ('Elbląg', 'warmińsko-mazurskie'),
  ('Ełk', 'warmińsko-mazurskie'),
  ('Frampol', 'lubelskie'),
  ('Frombork', 'warmińsko-mazurskie'),
  ('Garwolin', 'mazowieckie'),
  ('Gdańsk', 'pomorskie'),
  ('Gdynia', 'pomorskie'),
  ('Gielniów', 'mazowieckie'),
  ('Giżycko', 'warmińsko-mazurskie'),
  ('Glinojeck', 'mazowieckie'),
  ('Gliwice', 'śląskie'),
  ('Gniew', 'pomorskie'),
  ('Gniewkowo', 'kujawsko-pomorskie'),
  ('Gniezno', 'wielkopolskie'),
  ('Gogolin', 'opolskie'),
  ('Golczewo', 'zachodniopomorskie'),
  ('Goleniów', 'zachodniopomorskie'),
  ('Golina', 'wielkopolskie'),
  ('Golub-Dobrzyń', 'kujawsko-pomorskie'),
  ('Goniądz', 'podlaskie'),
  ('Goraj', 'lubelskie'),
  ('Gorlice', 'małopolskie'),
  ('Gorzów Wielkopolski', 'lubuskie'),
  ('Gorzów Śląski', 'opolskie'),
  ('Gostynin', 'mazowieckie'),
  ('Gostyń', 'wielkopolskie'),
  ('Gowarczów', 'świętokrzyskie'),
  ('Gozdnica', 'lubuskie'),
  ('Gołańcz', 'wielkopolskie'),
  ('Gołdap', 'warmińsko-mazurskie'),
  ('Gościno', 'zachodniopomorskie'),
  ('Grabów', 'łódzkie'),
  ('Grabów nad Prosną', 'wielkopolskie'),
  ('Grajewo', 'podlaskie'),
  ('Grodków', 'opolskie'),
  ('Grodzisk Mazowiecki', 'mazowieckie'),
  ('Grodzisk Wielkopolski', 'wielkopolskie'),
  ('Grudziądz', 'kujawsko-pomorskie'),
  ('Grybów', 'małopolskie'),
  ('Gryfice', 'zachodniopomorskie'),
  ('Gryfino', 'zachodniopomorskie'),
  ('Gryfów Śląski', 'dolnośląskie'),
  ('Grójec', 'mazowieckie'),
  ('Gubin', 'lubuskie'),
  ('Góra', 'dolnośląskie'),
  ('Góra Kalwaria', 'mazowieckie'),
  ('Górowo Iławeckie', 'warmińsko-mazurskie'),
  ('Górzno', 'kujawsko-pomorskie'),
  ('Gąbin', 'mazowieckie'),
  ('Gąsawa', 'kujawsko-pomorskie'),
  ('Głogów', 'dolnośląskie'),
  ('Głogów Małopolski', 'podkarpackie'),
  ('Głogówek', 'opolskie'),
  ('Głowaczów', 'mazowieckie'),
  ('Głowno', 'łódzkie'),
  ('Głubczyce', 'opolskie'),
  ('Głuchołazy', 'opolskie'),
  ('Głuszyca', 'dolnośląskie'),
  ('Hajnówka', 'podlaskie'),
  ('Halinów', 'mazowieckie'),
  ('Hel', 'pomorskie'),
  ('Hrubieszów', 'lubelskie'),
  ('Imielin', 'śląskie'),
  ('Inowrocław', 'kujawsko-pomorskie'),
  ('Inowłódz', 'łódzkie'),
  ('Iwaniska', 'świętokrzyskie'),
  ('Iwonicz-Zdrój', 'podkarpackie'),
  ('Izbica', 'lubelskie'),
  ('Izbica Kujawska', 'kujawsko-pomorskie'),
  ('Iława', 'warmińsko-mazurskie'),
  ('Iłowa', 'lubuskie'),
  ('Iłża', 'mazowieckie'),
  ('Ińsko', 'zachodniopomorskie'),
  ('Jabłonowo Pomorskie', 'kujawsko-pomorskie'),
  ('Jadów', 'mazowieckie'),
  ('Janikowo', 'kujawsko-pomorskie'),
  ('Janowiec Wielkopolski', 'kujawsko-pomorskie'),
  ('Janów', 'śląskie'),
  ('Janów Lubelski', 'lubelskie'),
  ('Janów Podlaski', 'lubelskie'),
  ('Jaraczewo', 'wielkopolskie'),
  ('Jarocin', 'wielkopolskie'),
  ('Jarosław', 'podkarpackie'),
  ('Jasień', 'lubuskie'),
  ('Jastarnia', 'pomorskie'),
  ('Jastrowie', 'wielkopolskie'),
  ('Jastrząb', 'mazowieckie'),
  ('Jastrzębie-Zdrój', 'śląskie'),
  ('Jasło', 'podkarpackie'),
  ('Jawor', 'dolnośląskie'),
  ('Jawornik Polski', 'podkarpackie'),
  ('Jaworzno', 'śląskie'),
  ('Jaworzyna Śląska', 'dolnośląskie'),
  ('Jedlicze', 'podkarpackie'),
  ('Jedlina-Zdrój', 'dolnośląskie'),
  ('Jedlnia-Letnisko', 'mazowieckie'),
  ('Jedwabne', 'podlaskie'),
  ('Jelcz-Laskowice', 'dolnośląskie'),
  ('Jelenia Góra', 'dolnośląskie'),
  ('Jeziorany', 'warmińsko-mazurskie'),
  ('Jeżów', 'łódzkie'),
  ('Jordanów', 'małopolskie'),
  ('Jutrosin', 'wielkopolskie'),
  ('Józefów', 'lubelskie'),
  ('Józefów', 'mazowieckie'),
  ('Józefów nad Wisłą', 'lubelskie'),
  ('Jędrzejów', 'świętokrzyskie'),
  ('Kaczory', 'wielkopolskie'),
  ('Kalety', 'śląskie'),
  ('Kalisz', 'wielkopolskie'),
  ('Kalisz Pomorski', 'zachodniopomorskie'),
  ('Kalwaria Zebrzydowska', 'małopolskie'),
  ('Kamieniec Ząbkowicki', 'dolnośląskie'),
  ('Kamienna Góra', 'dolnośląskie'),
  ('Kamień Krajeński', 'kujawsko-pomorskie'),
  ('Kamień Pomorski', 'zachodniopomorskie'),
  ('Kamieńsk', 'łódzkie'),
  ('Kamionka', 'lubelskie'),
  ('Karczew', 'mazowieckie'),
  ('Kargowa', 'lubuskie'),
  ('Karlino', 'zachodniopomorskie'),
  ('Karpacz', 'dolnośląskie'),
  ('Kartuzy', 'pomorskie'),
  ('Katowice', 'śląskie'),
  ('Kazanów', 'mazowieckie'),
  ('Kazimierz Dolny', 'lubelskie'),
  ('Kazimierza Wielka', 'świętokrzyskie'),
  ('Kałuszyn', 'mazowieckie'),
  ('Kańczuga', 'podkarpackie'),
  ('Kcynia', 'kujawsko-pomorskie'),
  ('Kielce', 'świętokrzyskie'),
  ('Kiernozia', 'łódzkie'),
  ('Kietrz', 'opolskie'),
  ('Kikół', 'kujawsko-pomorskie'),
  ('Kisielice', 'warmińsko-mazurskie'),
  ('Kleczew', 'wielkopolskie'),
  ('Kleszczele', 'podlaskie'),
  ('Klimontów', 'świętokrzyskie'),
  ('Kluczbork', 'opolskie'),
  ('Knurów', 'śląskie'),
  ('Knyszyn', 'podlaskie'),
  ('Kobylin', 'wielkopolskie'),
  ('Kobylnica', 'pomorskie'),
  ('Kobyłka', 'mazowieckie'),
  ('Kock', 'lubelskie'),
  ('Kolbuszowa', 'podkarpackie'),
  ('Kolno', 'podlaskie'),
  ('Kolonowskie', 'opolskie'),
  ('Koluszki', 'łódzkie'),
  ('Koniecpol', 'śląskie'),
  ('Konin', 'wielkopolskie'),
  ('Konstancin-Jeziorna', 'mazowieckie'),
  ('Konstantynów Łódzki', 'łódzkie'),
  ('Koprzywnica', 'świętokrzyskie'),
  ('Korfantów', 'opolskie'),
  ('Koronowo', 'kujawsko-pomorskie'),
  ('Korsze', 'warmińsko-mazurskie'),
  ('Kostrzyn', 'wielkopolskie'),
  ('Kostrzyn nad Odrą', 'lubuskie'),
  ('Koszalin', 'zachodniopomorskie'),
  ('Koszyce', 'małopolskie'),
  ('Kosów Lacki', 'mazowieckie'),
  ('Kowal', 'kujawsko-pomorskie'),
  ('Kowalewo Pomorskie', 'kujawsko-pomorskie'),
  ('Kowary', 'dolnośląskie'),
  ('Koziegłowy', 'śląskie'),
  ('Kozienice', 'mazowieckie'),
  ('Kołaczyce', 'podkarpackie'),
  ('Koło', 'wielkopolskie'),
  ('Kołobrzeg', 'zachodniopomorskie'),
  ('Końskie', 'świętokrzyskie'),
  ('Końskowola', 'lubelskie'),
  ('Kościan', 'wielkopolskie'),
  ('Kościerzyna', 'pomorskie'),
  ('Koźmin Wielkopolski', 'wielkopolskie'),
  ('Koźminek', 'wielkopolskie'),
  ('Kożuchów', 'lubuskie'),
  ('Krajenka', 'wielkopolskie'),
  ('Kraków', 'małopolskie'),
  ('Krapkowice', 'opolskie'),
  ('Krasnobród', 'lubelskie'),
  ('Krasnystaw', 'lubelskie'),
  ('Kraśnik', 'lubelskie'),
  ('Krobia', 'wielkopolskie'),
  ('Krosno', 'podkarpackie'),
  ('Krosno Odrzańskie', 'lubuskie'),
  ('Krotoszyn', 'wielkopolskie'),
  ('Krośniewice', 'łódzkie'),
  ('Kruszwica', 'kujawsko-pomorskie'),
  ('Krynica Morska', 'pomorskie'),
  ('Krynica-Zdrój', 'małopolskie'),
  ('Krynki', 'podlaskie'),
  ('Krzanowice', 'śląskie'),
  ('Krzepice', 'śląskie'),
  ('Krzeszowice', 'małopolskie'),
  ('Krzywiń', 'wielkopolskie'),
  ('Krzyż Wielkopolski', 'wielkopolskie'),
  ('Książ Wielki', 'małopolskie'),
  ('Książ Wielkopolski', 'wielkopolskie'),
  ('Kudowa-Zdrój', 'dolnośląskie'),
  ('Kunów', 'świętokrzyskie'),
  ('Kurów', 'lubelskie'),
  ('Kutno', 'łódzkie'),
  ('Kuźnia Raciborska', 'śląskie'),
  ('Kwidzyn', 'pomorskie'),
  ('Kórnik', 'wielkopolskie'),
  ('Kąty Wrocławskie', 'dolnośląskie'),
  ('Kędzierzyn-Koźle', 'opolskie'),
  ('Kępice', 'pomorskie'),
  ('Kępno', 'wielkopolskie'),
  ('Kętrzyn', 'warmińsko-mazurskie'),
  ('Kęty', 'małopolskie'),
  ('Kłecko', 'wielkopolskie'),
  ('Kłobuck', 'śląskie'),
  ('Kłodawa', 'wielkopolskie'),
  ('Kłodzko', 'dolnośląskie'),
  ('Latowicz', 'mazowieckie'),
  ('Legionowo', 'mazowieckie'),
  ('Legnica', 'dolnośląskie'),
  ('Lesko', 'podkarpackie'),
  ('Leszno', 'wielkopolskie'),
  ('Lewin Brzeski', 'opolskie'),
  ('Leśna', 'dolnośląskie'),
  ('Leśnica', 'opolskie'),
  ('Leżajsk', 'podkarpackie'),
  ('Libiąż', 'małopolskie'),
  ('Lidzbark', 'warmińsko-mazurskie'),
  ('Lidzbark Warmiński', 'warmińsko-mazurskie'),
  ('Limanowa', 'małopolskie'),
  ('Lipiany', 'zachodniopomorskie'),
  ('Lipno', 'kujawsko-pomorskie'),
  ('Lipsk', 'podlaskie'),
  ('Lipsko', 'mazowieckie'),
  ('Lubaczów', 'podkarpackie'),
  ('Lubartów', 'lubelskie'),
  ('Lubawa', 'warmińsko-mazurskie'),
  ('Lubawka', 'dolnośląskie'),
  ('Lubań', 'dolnośląskie'),
  ('Lubień Kujawski', 'kujawsko-pomorskie'),
  ('Lubin', 'dolnośląskie'),
  ('Lublin', 'lubelskie'),
  ('Lubliniec', 'śląskie'),
  ('Lubniewice', 'lubuskie'),
  ('Lubomierz', 'dolnośląskie'),
  ('Lubowidz', 'mazowieckie'),
  ('Luboń', 'wielkopolskie'),
  ('Lubraniec', 'kujawsko-pomorskie'),
  ('Lubsko', 'lubuskie'),
  ('Lubycza Królewska', 'lubelskie'),
  ('Lutomiersk', 'łódzkie'),
  ('Lututów', 'łódzkie'),
  ('Lwówek', 'wielkopolskie'),
  ('Lwówek Śląski', 'dolnośląskie'),
  ('Lądek-Zdrój', 'dolnośląskie'),
  ('Lębork', 'pomorskie'),
  ('Lędziny', 'śląskie'),
  ('Maciejowice', 'mazowieckie'),
  ('Magnuszew', 'mazowieckie'),
  ('Maków Mazowiecki', 'mazowieckie'),
  ('Maków Podhalański', 'małopolskie'),
  ('Malbork', 'pomorskie'),
  ('Margonin', 'wielkopolskie'),
  ('Marki', 'mazowieckie'),
  ('Maszewo', 'zachodniopomorskie'),
  ('Małkinia Górna', 'mazowieckie'),
  ('Małogoszcz', 'świętokrzyskie'),
  ('Małomice', 'lubuskie'),
  ('Miasteczko Krajeńskie', 'wielkopolskie'),
  ('Miasteczko Śląskie', 'śląskie'),
  ('Miastko', 'pomorskie'),
  ('Michałowo', 'podlaskie'),
  ('Miechów', 'małopolskie'),
  ('Miejska Górka', 'wielkopolskie'),
  ('Mielec', 'podkarpackie'),
  ('Mielno', 'zachodniopomorskie'),
  ('Mieroszów', 'dolnośląskie'),
  ('Mieszkowice', 'zachodniopomorskie'),
  ('Mieścisko', 'wielkopolskie'),
  ('Mikołajki', 'warmińsko-mazurskie'),
  ('Mikołów', 'śląskie'),
  ('Mikstat', 'wielkopolskie'),
  ('Milanówek', 'mazowieckie'),
  ('Milicz', 'dolnośląskie'),
  ('Mirosławiec', 'zachodniopomorskie'),
  ('Mirsk', 'dolnośląskie'),
  ('Międzybórz', 'dolnośląskie'),
  ('Międzychód', 'wielkopolskie'),
  ('Międzylesie', 'dolnośląskie'),
  ('Międzyrzec Podlaski', 'lubelskie'),
  ('Międzyrzecz', 'lubuskie'),
  ('Międzyzdroje', 'zachodniopomorskie'),
  ('Miękinia', 'dolnośląskie'),
  ('Miłakowo', 'warmińsko-mazurskie'),
  ('Miłomłyn', 'warmińsko-mazurskie'),
  ('Miłosław', 'wielkopolskie'),
  ('Mińsk Mazowiecki', 'mazowieckie'),
  ('Modliborzyce', 'lubelskie'),
  ('Mogielnica', 'mazowieckie'),
  ('Mogilno', 'kujawsko-pomorskie'),
  ('Morawica', 'świętokrzyskie'),
  ('Mordy', 'mazowieckie'),
  ('Moryń', 'zachodniopomorskie'),
  ('Morąg', 'warmińsko-mazurskie'),
  ('Mosina', 'wielkopolskie'),
  ('Mońki', 'podlaskie'),
  ('Mrocza', 'kujawsko-pomorskie'),
  ('Mrozy', 'mazowieckie'),
  ('Mrągowo', 'warmińsko-mazurskie'),
  ('Mszana Dolna', 'małopolskie'),
  ('Mszczonów', 'mazowieckie'),
  ('Murowana Goślina', 'wielkopolskie'),
  ('Muszyna', 'małopolskie'),
  ('Myszków', 'śląskie'),
  ('Myszyniec', 'mazowieckie'),
  ('Mysłowice', 'śląskie'),
  ('Myślenice', 'małopolskie'),
  ('Myślibórz', 'zachodniopomorskie'),
  ('Mława', 'mazowieckie'),
  ('Młynary', 'warmińsko-mazurskie'),
  ('Nakło nad Notecią', 'kujawsko-pomorskie'),
  ('Namysłów', 'opolskie'),
  ('Narol', 'podkarpackie'),
  ('Nasielsk', 'mazowieckie'),
  ('Nałęczów', 'lubelskie'),
  ('Nekla', 'wielkopolskie'),
  ('Nidzica', 'warmińsko-mazurskie'),
  ('Niemcza', 'dolnośląskie'),
  ('Niemodlin', 'opolskie'),
  ('Niepołomice', 'małopolskie'),
  ('Nieszawa', 'kujawsko-pomorskie'),
  ('Nisko', 'podkarpackie'),
  ('Nowa Dęba', 'podkarpackie'),
  ('Nowa Ruda', 'dolnośląskie'),
  ('Nowa Sarzyna', 'podkarpackie'),
  ('Nowa Sól', 'lubuskie'),
  ('Nowa Słupia', 'świętokrzyskie'),
  ('Nowe', 'kujawsko-pomorskie'),
  ('Nowe Brzesko', 'małopolskie'),
  ('Nowe Miasteczko', 'lubuskie'),
  ('Nowe Miasto', 'mazowieckie'),
  ('Nowe Miasto Lubawskie', 'warmińsko-mazurskie'),
  ('Nowe Miasto nad Pilicą', 'mazowieckie'),
  ('Nowe Skalmierzyce', 'wielkopolskie'),
  ('Nowe Warpno', 'zachodniopomorskie'),
  ('Nowogard', 'zachodniopomorskie'),
  ('Nowogrodziec', 'dolnośląskie'),
  ('Nowogród', 'podlaskie'),
  ('Nowogród Bobrzański', 'lubuskie'),
  ('Nowy Dwór Gdański', 'pomorskie'),
  ('Nowy Dwór Mazowiecki', 'mazowieckie'),
  ('Nowy Korczyn', 'świętokrzyskie'),
  ('Nowy Staw', 'pomorskie'),
  ('Nowy Sącz', 'małopolskie'),
  ('Nowy Targ', 'małopolskie'),
  ('Nowy Tomyśl', 'wielkopolskie'),
  ('Nowy Wiśnicz', 'małopolskie'),
  ('Nysa', 'opolskie'),
  ('Oborniki', 'wielkopolskie'),
  ('Oborniki Śląskie', 'dolnośląskie'),
  ('Obrzycko', 'wielkopolskie'),
  ('Odolanów', 'wielkopolskie'),
  ('Odrzywół', 'mazowieckie'),
  ('Ogrodzieniec', 'śląskie'),
  ('Okonek', 'wielkopolskie'),
  ('Olecko', 'warmińsko-mazurskie'),
  ('Olesno', 'opolskie'),
  ('Oleszyce', 'podkarpackie'),
  ('Oleśnica', 'dolnośląskie'),
  ('Oleśnica', 'świętokrzyskie'),
  ('Olkusz', 'małopolskie'),
  ('Olsztyn', 'warmińsko-mazurskie'),
  ('Olsztyn', 'śląskie'),
  ('Olsztynek', 'warmińsko-mazurskie'),
  ('Olszyna', 'dolnośląskie'),
  ('Opalenica', 'wielkopolskie'),
  ('Opatowiec', 'świętokrzyskie'),
  ('Opatów', 'świętokrzyskie'),
  ('Opatówek', 'wielkopolskie'),
  ('Opoczno', 'łódzkie'),
  ('Opole', 'opolskie'),
  ('Opole Lubelskie', 'lubelskie'),
  ('Orneta', 'warmińsko-mazurskie'),
  ('Orzesze', 'śląskie'),
  ('Orzysz', 'warmińsko-mazurskie'),
  ('Osieck', 'mazowieckie'),
  ('Osieczna', 'wielkopolskie'),
  ('Osiek', 'świętokrzyskie'),
  ('Osjaków', 'łódzkie'),
  ('Ostroróg', 'wielkopolskie'),
  ('Ostrowiec Świętokrzyski', 'świętokrzyskie'),
  ('Ostrołęka', 'mazowieckie'),
  ('Ostrzeszów', 'wielkopolskie'),
  ('Ostróda', 'warmińsko-mazurskie'),
  ('Ostrów Lubelski', 'lubelskie'),
  ('Ostrów Mazowiecka', 'mazowieckie'),
  ('Ostrów Wielkopolski', 'wielkopolskie'),
  ('Otmuchów', 'opolskie'),
  ('Otwock', 'mazowieckie'),
  ('Otyń', 'lubuskie'),
  ('Ozimek', 'opolskie'),
  ('Ozorków', 'łódzkie'),
  ('Oława', 'dolnośląskie'),
  ('Ośno Lubuskie', 'lubuskie'),
  ('Oświęcim', 'małopolskie'),
  ('Ożarów', 'świętokrzyskie'),
  ('Ożarów Mazowiecki', 'mazowieckie'),
  ('Pabianice', 'łódzkie'),
  ('Pacanów', 'świętokrzyskie'),
  ('Paczków', 'opolskie'),
  ('Pajęczno', 'łódzkie'),
  ('Pakość', 'kujawsko-pomorskie'),
  ('Parczew', 'lubelskie'),
  ('Parzęczew', 'łódzkie'),
  ('Pasym', 'warmińsko-mazurskie'),
  ('Pasłęk', 'warmińsko-mazurskie'),
  ('Pelplin', 'pomorskie'),
  ('Pełczyce', 'zachodniopomorskie'),
  ('Piaseczno', 'mazowieckie'),
  ('Piaski', 'lubelskie'),
  ('Piastów', 'mazowieckie'),
  ('Piechowice', 'dolnośląskie'),
  ('Piekary Śląskie', 'śląskie'),
  ('Piekoszów', 'świętokrzyskie'),
  ('Pieniężno', 'warmińsko-mazurskie'),
  ('Pierzchnica', 'świętokrzyskie'),
  ('Pieszyce', 'dolnośląskie'),
  ('Pieńsk', 'dolnośląskie'),
  ('Pilawa', 'mazowieckie'),
  ('Pilica', 'śląskie'),
  ('Pilzno', 'podkarpackie'),
  ('Pionki', 'mazowieckie'),
  ('Piotrków Kujawski', 'kujawsko-pomorskie'),
  ('Piotrków Trybunalski', 'łódzkie'),
  ('Pisz', 'warmińsko-mazurskie'),
  ('Piszczac', 'lubelskie'),
  ('Piwniczna-Zdrój', 'małopolskie'),
  ('Piątek', 'łódzkie'),
  ('Piła', 'wielkopolskie'),
  ('Piława Górna', 'dolnośląskie'),
  ('Pińczów', 'świętokrzyskie'),
  ('Pleszew', 'wielkopolskie'),
  ('Pniewy', 'wielkopolskie'),
  ('Pobiedziska', 'wielkopolskie'),
  ('Poddębice', 'łódzkie'),
  ('Podkowa Leśna', 'mazowieckie'),
  ('Pogorzela', 'wielkopolskie'),
  ('Polanica-Zdrój', 'dolnośląskie'),
  ('Polanów', 'zachodniopomorskie'),
  ('Police', 'zachodniopomorskie'),
  ('Polkowice', 'dolnośląskie'),
  ('Poniatowa', 'lubelskie'),
  ('Poniec', 'wielkopolskie'),
  ('Poręba', 'śląskie'),
  ('Poznań', 'wielkopolskie'),
  ('Połaniec', 'świętokrzyskie'),
  ('Połczyn-Zdrój', 'zachodniopomorskie'),
  ('Prabuty', 'pomorskie'),
  ('Praszka', 'opolskie'),
  ('Prochowice', 'dolnośląskie'),
  ('Proszowice', 'małopolskie'),
  ('Pruchnik', 'podkarpackie'),
  ('Prudnik', 'opolskie'),
  ('Prusice', 'dolnośląskie'),
  ('Pruszcz', 'kujawsko-pomorskie'),
  ('Pruszcz Gdański', 'pomorskie'),
  ('Pruszków', 'mazowieckie'),
  ('Przasnysz', 'mazowieckie'),
  ('Przecław', 'podkarpackie'),
  ('Przedbórz', 'łódzkie'),
  ('Przedecz', 'wielkopolskie'),
  ('Przemków', 'dolnośląskie'),
  ('Przemyśl', 'podkarpackie'),
  ('Przeworsk', 'podkarpackie'),
  ('Przyrów', 'śląskie'),
  ('Przysucha', 'mazowieckie'),
  ('Przytyk', 'mazowieckie'),
  ('Prószków', 'opolskie'),
  ('Pszczyna', 'śląskie'),
  ('Pszów', 'śląskie'),
  ('Puck', 'pomorskie'),
  ('Puszczykowo', 'wielkopolskie'),
  ('Puławy', 'lubelskie'),
  ('Pułtusk', 'mazowieckie'),
  ('Pyrzyce', 'zachodniopomorskie'),
  ('Pyskowice', 'śląskie'),
  ('Pyzdry', 'wielkopolskie'),
  ('Płock', 'mazowieckie'),
  ('Płoty', 'zachodniopomorskie'),
  ('Płońsk', 'mazowieckie'),
  ('Rabka-Zdrój', 'małopolskie'),
  ('Racibórz', 'śląskie'),
  ('Raciąż', 'mazowieckie'),
  ('Radków', 'dolnośląskie'),
  ('Radlin', 'śląskie'),
  ('Radom', 'mazowieckie'),
  ('Radomsko', 'łódzkie'),
  ('Radomyśl Wielki', 'podkarpackie'),
  ('Radoszyce', 'świętokrzyskie'),
  ('Radymno', 'podkarpackie'),
  ('Radziejów', 'kujawsko-pomorskie'),
  ('Radzionków', 'śląskie'),
  ('Radzymin', 'mazowieckie'),
  ('Radzyń Chełmiński', 'kujawsko-pomorskie'),
  ('Radzyń Podlaski', 'lubelskie'),
  ('Radłów', 'małopolskie'),
  ('Rajgród', 'podlaskie'),
  ('Rakoniewice', 'wielkopolskie'),
  ('Raszków', 'wielkopolskie'),
  ('Rawa Mazowiecka', 'łódzkie'),
  ('Rawicz', 'wielkopolskie'),
  ('Recz', 'zachodniopomorskie'),
  ('Reda', 'pomorskie'),
  ('Rejowiec', 'lubelskie'),
  ('Rejowiec Fabryczny', 'lubelskie'),
  ('Resko', 'zachodniopomorskie'),
  ('Reszel', 'warmińsko-mazurskie'),
  ('Rogoźno', 'wielkopolskie'),
  ('Ropczyce', 'podkarpackie'),
  ('Rozprza', 'łódzkie'),
  ('Ruciane-Nida', 'warmińsko-mazurskie'),
  ('Ruda Śląska', 'śląskie'),
  ('Rudnik nad Sanem', 'podkarpackie'),
  ('Rumia', 'pomorskie'),
  ('Rybnik', 'śląskie'),
  ('Rychtal', 'wielkopolskie'),
  ('Rychwał', 'wielkopolskie'),
  ('Rydułtowy', 'śląskie'),
  ('Rydzyna', 'wielkopolskie'),
  ('Ryglice', 'małopolskie'),
  ('Ryki', 'lubelskie'),
  ('Rymanów', 'podkarpackie'),
  ('Ryn', 'warmińsko-mazurskie'),
  ('Rypin', 'kujawsko-pomorskie'),
  ('Rzepin', 'lubuskie'),
  ('Rzeszów', 'podkarpackie'),
  ('Rzgów', 'łódzkie'),
  ('Różan', 'mazowieckie'),
  ('Sandomierz', 'świętokrzyskie'),
  ('Sanniki', 'mazowieckie'),
  ('Sanok', 'podkarpackie'),
  ('Sejny', 'podlaskie'),
  ('Serock', 'mazowieckie'),
  ('Sianów', 'zachodniopomorskie'),
  ('Siechnice', 'dolnośląskie'),
  ('Siedlce', 'mazowieckie'),
  ('Siedliszcze', 'lubelskie'),
  ('Siemianowice Śląskie', 'śląskie'),
  ('Siemiatycze', 'podlaskie'),
  ('Sieniawa', 'podkarpackie'),
  ('Siennica', 'mazowieckie'),
  ('Sienno', 'mazowieckie'),
  ('Sieradz', 'łódzkie'),
  ('Sieraków', 'wielkopolskie'),
  ('Sierpc', 'mazowieckie'),
  ('Siewierz', 'śląskie'),
  ('Skalbmierz', 'świętokrzyskie'),
  ('Skarszewy', 'pomorskie'),
  ('Skaryszew', 'mazowieckie'),
  ('Skarżysko-Kamienna', 'świętokrzyskie'),
  ('Skawina', 'małopolskie'),
  ('Skała', 'małopolskie'),
  ('Skierniewice', 'łódzkie'),
  ('Skoczów', 'śląskie'),
  ('Skoki', 'wielkopolskie'),
  ('Skwierzyna', 'lubuskie'),
  ('Skórcz', 'pomorskie'),
  ('Skępe', 'kujawsko-pomorskie'),
  ('Sobków', 'świętokrzyskie'),
  ('Sobótka', 'dolnośląskie'),
  ('Sochaczew', 'mazowieckie'),
  ('Sochocin', 'mazowieckie'),
  ('Sokołów Małopolski', 'podkarpackie'),
  ('Sokołów Podlaski', 'mazowieckie'),
  ('Sokółka', 'podlaskie'),
  ('Solec Kujawski', 'kujawsko-pomorskie'),
  ('Solec nad Wisłą', 'mazowieckie'),
  ('Sompolno', 'wielkopolskie'),
  ('Sopot', 'pomorskie'),
  ('Sosnowiec', 'śląskie'),
  ('Sośnicowice', 'śląskie'),
  ('Stalowa Wola', 'podkarpackie'),
  ('Stanisławów', 'mazowieckie'),
  ('Starachowice', 'świętokrzyskie'),
  ('Stargard', 'zachodniopomorskie'),
  ('Starogard Gdański', 'pomorskie'),
  ('Staroźreby', 'mazowieckie'),
  ('Stary Sącz', 'małopolskie'),
  ('Staszów', 'świętokrzyskie'),
  ('Stawiski', 'podlaskie'),
  ('Stawiszyn', 'wielkopolskie'),
  ('Stepnica', 'zachodniopomorskie'),
  ('Stoczek Łukowski', 'lubelskie'),
  ('Stopnica', 'świętokrzyskie'),
  ('Stronie Śląskie', 'dolnośląskie'),
  ('Strumień', 'śląskie'),
  ('Stryków', 'łódzkie'),
  ('Strzegom', 'dolnośląskie'),
  ('Strzelce Krajeńskie', 'lubuskie'),
  ('Strzelce Opolskie', 'opolskie'),
  ('Strzeleczki', 'opolskie'),
  ('Strzelin', 'dolnośląskie'),
  ('Strzelno', 'kujawsko-pomorskie'),
  ('Strzyżów', 'podkarpackie'),
  ('Stąporków', 'świętokrzyskie'),
  ('Stęszew', 'wielkopolskie'),
  ('Sucha Beskidzka', 'małopolskie'),
  ('Suchań', 'zachodniopomorskie'),
  ('Suchedniów', 'świętokrzyskie'),
  ('Suchowola', 'podlaskie'),
  ('Sulechów', 'lubuskie'),
  ('Sulejów', 'łódzkie'),
  ('Sulejówek', 'mazowieckie'),
  ('Sulmierzyce', 'wielkopolskie'),
  ('Sulęcin', 'lubuskie'),
  ('Supraśl', 'podlaskie'),
  ('Suraż', 'podlaskie'),
  ('Susz', 'warmińsko-mazurskie'),
  ('Suwałki', 'podlaskie'),
  ('Sułkowice', 'małopolskie'),
  ('Swarzędz', 'wielkopolskie'),
  ('Syców', 'dolnośląskie'),
  ('Szadek', 'łódzkie'),
  ('Szamocin', 'wielkopolskie'),
  ('Szamotuły', 'wielkopolskie'),
  ('Szczawnica', 'małopolskie'),
  ('Szczawno-Zdrój', 'dolnośląskie'),
  ('Szczebrzeszyn', 'lubelskie'),
  ('Szczecin', 'zachodniopomorskie'),
  ('Szczecinek', 'zachodniopomorskie'),
  ('Szczekociny', 'śląskie'),
  ('Szczucin', 'małopolskie'),
  ('Szczuczyn', 'podlaskie'),
  ('Szczyrk', 'śląskie'),
  ('Szczytna', 'dolnośląskie'),
  ('Szczytno', 'warmińsko-mazurskie'),
  ('Szepietowo', 'podlaskie'),
  ('Szklarska Poręba', 'dolnośląskie'),
  ('Szlichtyngowa', 'lubuskie'),
  ('Szprotawa', 'lubuskie'),
  ('Sztum', 'pomorskie'),
  ('Szubin', 'kujawsko-pomorskie'),
  ('Szydłowiec', 'mazowieckie'),
  ('Szydłów', 'świętokrzyskie'),
  ('Sędziszów', 'świętokrzyskie'),
  ('Sędziszów Małopolski', 'podkarpackie'),
  ('Sępopol', 'warmińsko-mazurskie'),
  ('Sępólno Krajeńskie', 'kujawsko-pomorskie'),
  ('Sława', 'lubuskie'),
  ('Sławków', 'śląskie'),
  ('Sławno', 'zachodniopomorskie'),
  ('Słomniki', 'małopolskie'),
  ('Słubice', 'lubuskie'),
  ('Słupca', 'wielkopolskie'),
  ('Słupsk', 'pomorskie'),
  ('Tarczyn', 'mazowieckie'),
  ('Tarnobrzeg', 'podkarpackie'),
  ('Tarnogród', 'lubelskie'),
  ('Tarnowskie Góry', 'śląskie'),
  ('Tarnów', 'małopolskie'),
  ('Tczew', 'pomorskie'),
  ('Terespol', 'lubelskie'),
  ('Tolkmicko', 'warmińsko-mazurskie'),
  ('Tomaszów Lubelski', 'lubelskie'),
  ('Tomaszów Mazowiecki', 'łódzkie'),
  ('Toruń', 'kujawsko-pomorskie'),
  ('Torzym', 'lubuskie'),
  ('Toszek', 'śląskie'),
  ('Trzcianka', 'wielkopolskie'),
  ('Trzciel', 'lubuskie'),
  ('Trzcińsko-Zdrój', 'zachodniopomorskie'),
  ('Trzebiatów', 'zachodniopomorskie'),
  ('Trzebinia', 'małopolskie'),
  ('Trzebnica', 'dolnośląskie'),
  ('Trzemeszno', 'wielkopolskie'),
  ('Tuchola', 'kujawsko-pomorskie'),
  ('Tuchów', 'małopolskie'),
  ('Tuczno', 'zachodniopomorskie'),
  ('Tuliszków', 'wielkopolskie'),
  ('Turek', 'wielkopolskie'),
  ('Turobin', 'lubelskie'),
  ('Tuszyn', 'łódzkie'),
  ('Tułowice', 'opolskie'),
  ('Twardogóra', 'dolnośląskie'),
  ('Tychowo', 'zachodniopomorskie'),
  ('Tychy', 'śląskie'),
  ('Tyczyn', 'podkarpackie'),
  ('Tykocin', 'podlaskie'),
  ('Tyszowce', 'lubelskie'),
  ('Tłuszcz', 'mazowieckie'),
  ('Ujazd', 'opolskie'),
  ('Ujazd', 'łódzkie'),
  ('Ujście', 'wielkopolskie'),
  ('Ulanów', 'podkarpackie'),
  ('Uniejów', 'łódzkie'),
  ('Urzędów', 'lubelskie'),
  ('Ustka', 'pomorskie'),
  ('Ustroń', 'śląskie'),
  ('Ustrzyki Dolne', 'podkarpackie'),
  ('Wadowice', 'małopolskie'),
  ('Warka', 'mazowieckie'),
  ('Warszawa', 'mazowieckie'),
  ('Warta', 'łódzkie'),
  ('Wasilków', 'podlaskie'),
  ('Wałbrzych', 'dolnośląskie'),
  ('Wałcz', 'zachodniopomorskie'),
  ('Wejherowo', 'pomorskie'),
  ('Wielbark', 'warmińsko-mazurskie'),
  ('Wieleń', 'wielkopolskie'),
  ('Wielichowo', 'wielkopolskie'),
  ('Wieliczka', 'małopolskie'),
  ('Wieluń', 'łódzkie'),
  ('Wieruszów', 'łódzkie'),
  ('Wilamowice', 'śląskie'),
  ('Wiskitki', 'mazowieckie'),
  ('Wisła', 'śląskie'),
  ('Witkowo', 'wielkopolskie'),
  ('Witnica', 'lubuskie'),
  ('Wiązów', 'dolnośląskie'),
  ('Więcbork', 'kujawsko-pomorskie'),
  ('Wiślica', 'świętokrzyskie'),
  ('Wleń', 'dolnośląskie'),
  ('Wodzisław', 'świętokrzyskie'),
  ('Wodzisław Śląski', 'śląskie'),
  ('Wojcieszów', 'dolnośląskie'),
  ('Wojkowice', 'śląskie'),
  ('Wojnicz', 'małopolskie'),
  ('Wolbrom', 'małopolskie'),
  ('Wolbórz', 'łódzkie'),
  ('Wolin', 'zachodniopomorskie'),
  ('Wolsztyn', 'wielkopolskie'),
  ('Wołczyn', 'opolskie'),
  ('Wołomin', 'mazowieckie'),
  ('Wołów', 'dolnośląskie'),
  ('Woźniki', 'śląskie'),
  ('Wrocław', 'dolnośląskie'),
  ('Wronki', 'wielkopolskie'),
  ('Września', 'wielkopolskie'),
  ('Wschowa', 'lubuskie'),
  ('Wyrzysk', 'wielkopolskie'),
  ('Wysoka', 'wielkopolskie'),
  ('Wysokie Mazowieckie', 'podlaskie'),
  ('Wyszków', 'mazowieckie'),
  ('Wyszogród', 'mazowieckie'),
  ('Wyśmierzyce', 'mazowieckie'),
  ('Wąbrzeźno', 'kujawsko-pomorskie'),
  ('Wąchock', 'świętokrzyskie'),
  ('Wągrowiec', 'wielkopolskie'),
  ('Wąsosz', 'dolnośląskie'),
  ('Wąwolnica', 'lubelskie'),
  ('Węgliniec', 'dolnośląskie'),
  ('Węgorzewo', 'warmińsko-mazurskie'),
  ('Węgorzyno', 'zachodniopomorskie'),
  ('Węgrów', 'mazowieckie'),
  ('Władysławowo', 'pomorskie'),
  ('Włocławek', 'kujawsko-pomorskie'),
  ('Włodawa', 'lubelskie'),
  ('Włodowice', 'śląskie'),
  ('Włoszczowa', 'świętokrzyskie'),
  ('Zabrze', 'śląskie'),
  ('Zabłudów', 'podlaskie'),
  ('Zagórz', 'podkarpackie'),
  ('Zagórów', 'wielkopolskie'),
  ('Zakliczyn', 'małopolskie'),
  ('Zaklików', 'podkarpackie'),
  ('Zakopane', 'małopolskie'),
  ('Zakroczym', 'mazowieckie'),
  ('Zalewo', 'warmińsko-mazurskie'),
  ('Zambrów', 'podlaskie'),
  ('Zamość', 'lubelskie'),
  ('Zaniemyśl', 'wielkopolskie'),
  ('Zator', 'małopolskie'),
  ('Zawadzkie', 'opolskie'),
  ('Zawichost', 'świętokrzyskie'),
  ('Zawidów', 'dolnośląskie'),
  ('Zawiercie', 'śląskie'),
  ('Zbąszynek', 'lubuskie'),
  ('Zbąszyń', 'wielkopolskie'),
  ('Zduny', 'wielkopolskie'),
  ('Zduńska Wola', 'łódzkie'),
  ('Zdzieszowice', 'opolskie'),
  ('Zelów', 'łódzkie'),
  ('Zgierz', 'łódzkie'),
  ('Zgorzelec', 'dolnośląskie'),
  ('Zielona Góra', 'lubuskie'),
  ('Zielonka', 'mazowieckie'),
  ('Ziębice', 'dolnośląskie'),
  ('Zwierzyniec', 'lubelskie'),
  ('Zwoleń', 'mazowieckie'),
  ('Ząbki', 'mazowieckie'),
  ('Ząbkowice Śląskie', 'dolnośląskie'),
  ('Złocieniec', 'zachodniopomorskie'),
  ('Złoczew', 'łódzkie'),
  ('Złotoryja', 'dolnośląskie'),
  ('Złoty Stok', 'dolnośląskie'),
  ('Złotów', 'wielkopolskie'),
  ('Ćmielów', 'świętokrzyskie'),
  ('Łabiszyn', 'kujawsko-pomorskie'),
  ('Łagów', 'świętokrzyskie'),
  ('Łapy', 'podlaskie'),
  ('Łasin', 'kujawsko-pomorskie'),
  ('Łask', 'łódzkie'),
  ('Łaskarzew', 'mazowieckie'),
  ('Łaszczów', 'lubelskie'),
  ('Łaziska Górne', 'śląskie'),
  ('Łazy', 'śląskie'),
  ('Łańcut', 'podkarpackie'),
  ('Łeba', 'pomorskie'),
  ('Łobez', 'zachodniopomorskie'),
  ('Łobżenica', 'wielkopolskie'),
  ('Łochów', 'mazowieckie'),
  ('Łomianki', 'mazowieckie'),
  ('Łomża', 'podlaskie'),
  ('Łopuszno', 'świętokrzyskie'),
  ('Łosice', 'mazowieckie'),
  ('Łowicz', 'łódzkie'),
  ('Łuków', 'lubelskie'),
  ('Łódź', 'łódzkie'),
  ('Łęczna', 'lubelskie'),
  ('Łęczyca', 'łódzkie'),
  ('Łęknica', 'lubuskie'),
  ('Ścinawa', 'dolnośląskie'),
  ('Ślesin', 'wielkopolskie'),
  ('Śmigiel', 'wielkopolskie'),
  ('Śrem', 'wielkopolskie'),
  ('Środa Wielkopolska', 'wielkopolskie'),
  ('Środa Śląska', 'dolnośląskie'),
  ('Świdnica', 'dolnośląskie'),
  ('Świdnik', 'lubelskie'),
  ('Świdwin', 'zachodniopomorskie'),
  ('Świebodzice', 'dolnośląskie'),
  ('Świebodzin', 'lubuskie'),
  ('Świecie', 'kujawsko-pomorskie'),
  ('Świeradów-Zdrój', 'dolnośląskie'),
  ('Świerzawa', 'dolnośląskie'),
  ('Świnoujście', 'zachodniopomorskie'),
  ('Świątniki Górne', 'małopolskie'),
  ('Świętochłowice', 'śląskie'),
  ('Żabno', 'małopolskie'),
  ('Żagań', 'lubuskie'),
  ('Żarki', 'śląskie'),
  ('Żarnów', 'łódzkie'),
  ('Żary', 'lubuskie'),
  ('Żarów', 'dolnośląskie'),
  ('Żelechów', 'mazowieckie'),
  ('Żerków', 'wielkopolskie'),
  ('Żmigród', 'dolnośląskie'),
  ('Żnin', 'kujawsko-pomorskie'),
  ('Żory', 'śląskie'),
  ('Żukowo', 'pomorskie'),
  ('Żuromin', 'mazowieckie'),
  ('Żychlin', 'łódzkie'),
  ('Żyrardów', 'mazowieckie'),
  ('Żywiec', 'śląskie')
on conflict do nothing;

create index if not exists miasta_wojewodztwa_norm_idx
  on public.miasta_wojewodztwa (public.normalizuj_tekst_wyszukiwania(nazwa));

-- Czy obszar regionalny obejmuje miejscowość? Dla zwykłego miasta zwraca false
-- (miasta porównują funkcje niżej). Gdy znamy województwo, ono decyduje;
-- w przeciwnym razie szukamy miasta w miasta_wojewodztwa.
create or replace function public.obszar_regionalny_obejmuje(
    p_obszar text,
    p_miejscowosc text,
    p_wojewodztwo text default null
)
returns boolean
language sql
stable
security definer
set search_path to ''
as $$
    select case
        when public.normalizuj_tekst_wyszukiwania(p_obszar) = 'cala polska'
            then true
        when public.normalizuj_tekst_wyszukiwania(p_obszar) not like 'woj %'
            then false
        when nullif(trim(p_wojewodztwo), '') is not null
            then public.normalizuj_tekst_wyszukiwania(p_obszar) =
                 'woj ' || public.normalizuj_tekst_wyszukiwania(p_wojewodztwo)
        else exists (
            select 1
            from public.miasta_wojewodztwa m
            where public.normalizuj_tekst_wyszukiwania(m.nazwa) =
                  public.normalizuj_tekst_wyszukiwania(p_miejscowosc)
              and public.normalizuj_tekst_wyszukiwania(p_obszar) =
                  'woj ' || public.normalizuj_tekst_wyszukiwania(m.wojewodztwo)
        )
    end;
$$;

revoke all on function public.obszar_regionalny_obejmuje(text, text, text) from public, anon, authenticated;
grant execute on function public.obszar_regionalny_obejmuje(text, text, text) to service_role;

-- Poniżej obecne funkcje z bazy; zmieniony jest tylko warunek obszaru.

CREATE OR REPLACE FUNCTION public.pobierz_perfect_match_leada(p_id_leada uuid)
 RETURNS TABLE(id_agencji uuid, nazwa_agencji text, wynik_match numeric, liczba_kryteriow integer)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
    v_miejscowosc text;
    v_suma_wag numeric;
    v_wojewodztwo text;
begin
    if p_id_leada is null then
        raise exception 'Brak ID leada';
    end if;

    select
        l.miejscowosc
    into
        v_miejscowosc
    from public.leady l
    where l.id = p_id_leada;

    if v_miejscowosc is null then
        raise exception 'Nie znaleziono leada';
    end if;

    -- Województwo z wyceny klienta (rozstrzyga miasta o tej samej nazwie i wsie).
    select nullif(trim(v.input_snapshot ->> 'voivodeship'), '')
    into v_wojewodztwo
    from public.lead_valuations v
    where v.lead_id = p_id_leada
    order by v.linked_at desc nulls last
    limit 1;

    select
        coalesce(
            sum(
                case p.priorytet
                    when 1 then 50
                    when 2 then 30
                    when 3 then 20
                    else 0
                end
            ),
            0
        )
    into
        v_suma_wag
    from public.leady_match_preferencje p
    where p.id_leada = p_id_leada;

    if v_suma_wag <= 0 then
        return;
    end if;

    return query
    select
        a.id,
        a.nazwa,

        round(
            (
                sum(
                    (
                        coalesce(
                            amk.poziom,
                            0
                        )::numeric
                        / 5
                    )
                    *
                    case lmp.priorytet
                        when 1 then 50
                        when 2 then 30
                        when 3 then 20
                        else 0
                    end
                )
                /
                v_suma_wag
            )
            * 100,
            1
        ) as wynik_match,

        count(
            lmp.id_kategorii
        )::integer
            as liczba_kryteriow

    from public.agencje a

    cross join public.leady_match_preferencje lmp

    left join public.agencje_match_kategorie amk
        on amk.id_agencji = a.id
       and amk.id_kategorii =
            lmp.id_kategorii

    where
        lmp.id_leada = p_id_leada

        and a.profil_uzupelniony = true

        -- EXISTS zamiast JOIN: kilka pasujących obszarów nie może zawyżyć wyniku.
        and exists (
            select 1
            from public.miejscowosci_agencji ma
            where ma.id_agencji = a.id
              and (
                  lower(trim(ma.miejscowosc)) = lower(trim(v_miejscowosc))
                  or public.obszar_regionalny_obejmuje(
                      ma.miejscowosc, v_miejscowosc, v_wojewodztwo
                  )
              )
        )

    group by
        a.id,
        a.nazwa

    order by
        wynik_match desc,
        a.nazwa;
end;
$function$;

CREATE OR REPLACE FUNCTION public.pobierz_publiczny_match_agencji(p_miejscowosc text, p_kategorie text[])
 RETURNS TABLE(id_agencji uuid, wynik_match numeric, liczba_kryteriow integer)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
    v_liczba integer;
    v_suma_wag numeric;
begin
    if p_miejscowosc is null
       or trim(p_miejscowosc) = '' then
        raise exception
            'Brak miejscowości';
    end if;

    v_liczba :=
        coalesce(
            array_length(
                p_kategorie,
                1
            ),
            0
        );

    if v_liczba < 1
       or v_liczba > 3 then
        raise exception
            'Należy wybrać od 1 do 3 kategorii';
    end if;

    if exists (
        select 1
        from unnest(
            p_kategorie
        ) as wybrana(id)
        where not exists (
            select 1
            from public.match_kategorie k
            where k.id =
                upper(
                    trim(
                        wybrana.id
                    )
                )
              and k.aktywna = true
        )
    ) then
        raise exception
            'Wybrano nieprawidłową kategorię';
    end if;

    if (
        select count(
            distinct upper(
                trim(id)
            )
        )
        from unnest(
            p_kategorie
        ) as wybrana(id)
    ) <> v_liczba then
        raise exception
            'Kategorie nie mogą się powtarzać';
    end if;

    select
        sum(
            case pozycja
                when 1 then 50
                when 2 then 30
                when 3 then 20
                else 0
            end
        )
    into v_suma_wag
    from unnest(
        p_kategorie
    ) with ordinality
        as wybrana(
            id,
            pozycja
        );

    return query
    with preferencje as (
        select
            upper(
                trim(
                    wybrana.id
                )
            ) as id_kategorii,

            wybrana.pozycja::integer
                as priorytet,

            case wybrana.pozycja
                when 1 then 50
                when 2 then 30
                when 3 then 20
                else 0
            end::numeric
                as waga

        from unnest(
            p_kategorie
        ) with ordinality
            as wybrana(
                id,
                pozycja
            )
    )

    select
        a.id,

        round(
            (
                sum(
                    (
                        coalesce(
                            amk.poziom,
                            0
                        )::numeric
                        / 5
                    )
                    *
                    p.waga
                )
                /
                v_suma_wag
            )
            * 100,
            1
        ) as wynik_match,

        count(
            p.id_kategorii
        )::integer
            as liczba_kryteriow

    from public.agencje a

    cross join preferencje p

    left join
        public.agencje_match_kategorie amk
        on amk.id_agencji =
            a.id
       and amk.id_kategorii =
            p.id_kategorii

    where
        a.profil_uzupelniony = true

        and a.profil_publiczny = true

        and exists (
            select 1
            from public.miejscowosci_agencji ma
            where ma.id_agencji =
                a.id
              and (
                  lower(trim(ma.miejscowosc)) = lower(trim(p_miejscowosc))
                  or public.obszar_regionalny_obejmuje(
                      ma.miejscowosc, p_miejscowosc
                  )
              )
        )

    group by
        a.id

    order by
        wynik_match desc,
        a.id;
end;
$function$;

CREATE OR REPLACE FUNCTION public.pobierz_publiczne_agencje(p_miejscowosc text DEFAULT NULL::text, p_szukaj text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$

declare

    v_result jsonb;

    v_szukaj text;

    v_miejscowosc text;

begin

    if p_szukaj is null then

        v_szukaj := null;

    else

        v_szukaj :=

            public.normalizuj_tekst_wyszukiwania(

                p_szukaj

            );

    end if;



    if p_miejscowosc is null then

        v_miejscowosc := null;

    else

        v_miejscowosc :=

            public.normalizuj_tekst_wyszukiwania(

                p_miejscowosc

            );

    end if;



    select coalesce(

        jsonb_agg(

            jsonb_build_object(

                'id', a.id,

                'slug', a.slug,

                'nazwa', a.nazwa,

                'opis', a.opis,

                'urlLogo', a.url_logo,



                'miejscowosci',

                coalesce(

                    (

                        select jsonb_agg(

                            ma.miejscowosc

                            order by ma.miejscowosc

                        )

                        from public.miejscowosci_agencji ma

                        where ma.id_agencji = a.id

                    ),

                    '[]'::jsonb

                ),



                'uslugi',
                coalesce(
                    -- Profil Perfect Match (K01–K12): najpierw główne specjalizacje (poziom 5).
                    (
                        select jsonb_agg(
                            jsonb_build_object(
                                'id', k.id,
                                'nazwa', k.nazwa
                            )
                            order by amk.poziom desc, k.kolejnosc
                        )
                        from public.agencje_match_kategorie amk
                        join public.match_kategorie k
                            on k.id = amk.id_kategorii
                        where amk.id_agencji = a.id
                          and amk.poziom >= 3
                          and k.aktywna = true
                    ),
                    -- Starsze profile bez K01–K12: dawna lista usług.
                    (
                        select jsonb_agg(
                            jsonb_build_object(
                                'id', u.id,
                                'nazwa', u.nazwa
                            )
                            order by u.nazwa
                        )
                        from public.uslugi_agencji ua
                        join public.uslugi u
                            on u.id = ua.id_uslugi
                        where ua.id_agencji = a.id
                    ),
                    '[]'::jsonb
                ),

                'liczbaOgloszen',

                (

                    select count(*)

                    from public.ogloszenia_agencji o

                    where o.id_agencji = a.id

                      and lower(

                          coalesce(

                              o.status,

                              'aktywne'

                          )

                      ) in (

                          'aktywne',

                          'active'

                      )

                )

            )

            order by a.nazwa

        ),

        '[]'::jsonb

    )

    into v_result

    from public.agencje a

    where a.profil_publiczny = true

      and a.profil_uzupelniony = true

      and a.slug is not null



      and (

          v_szukaj is null

          or v_szukaj = ''

          or public.normalizuj_tekst_wyszukiwania(

              a.nazwa

          ) like

              '%' ||

              v_szukaj ||

              '%'

      )



      and (

          v_miejscowosc is null

          or v_miejscowosc = ''

          or exists (

              select 1

              from public.miejscowosci_agencji ma

              where ma.id_agencji = a.id

                and (
                    public.normalizuj_tekst_wyszukiwania(ma.miejscowosc) = v_miejscowosc
                    or public.obszar_regionalny_obejmuje(
                        ma.miejscowosc, p_miejscowosc
                    )
                )

          )

      );



    return v_result;

end;

$function$;

commit;
