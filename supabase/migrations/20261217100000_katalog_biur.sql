-- Katalog biur i agencji nieruchomości (dane firmowe z rejestrów publicznych i stron www biur).
-- Niezależny od tabeli `agencje` (konta agencji zarejestrowanych w LeadChecker).
-- Dostęp: RLS włączony, brak polityk dla anon/authenticated (tylko service_role / panel Supabase).

create extension if not exists pg_trgm with schema extensions;
create extension if not exists unaccent with schema extensions;

-- Normalizacja tekstu do deduplikacji i wyszukiwania (małe litery, bez polskich znaków i interpunkcji).
create or replace function public.katalog_normalizuj(t text)
returns text
language sql
immutable
parallel safe
set search_path = ''
as $$
  select nullif(trim(regexp_replace(
    lower(extensions.unaccent('extensions.unaccent'::regdictionary, coalesce(t, ''))),
    '[^a-z0-9]+', ' ', 'g')), '')
$$;

-- Słowniki ---------------------------------------------------------------

create table public.kategorie (
  id smallint generated always as identity primary key,
  kod text not null unique,
  nazwa text not null,
  opis text,
  tylko_recznie boolean not null default false
);

insert into public.kategorie (kod, nazwa, opis, tylko_recznie) values
  ('agencja_nieruchomosci', 'Agencja nieruchomości', 'Sieć, franczyza lub firma z kilkoma oddziałami', false),
  ('biuro_nieruchomosci', 'Biuro nieruchomości', 'Lokalne biuro pośrednictwa (jedna lokalizacja)', false),
  ('flipper', 'Flipper', 'Firma kupująca nieruchomości do odsprzedaży. Przypisywana ręcznie.', true);

create table public.wojewodztwa (
  id smallint primary key,            -- kod TERYT (np. 16 = opolskie)
  nazwa text not null unique
);

insert into public.wojewodztwa (id, nazwa) values
  (2, 'dolnośląskie'), (4, 'kujawsko-pomorskie'), (6, 'lubelskie'), (8, 'lubuskie'),
  (10, 'łódzkie'), (12, 'małopolskie'), (14, 'mazowieckie'), (16, 'opolskie'),
  (18, 'podkarpackie'), (20, 'podlaskie'), (22, 'pomorskie'), (24, 'śląskie'),
  (26, 'świętokrzyskie'), (28, 'warmińsko-mazurskie'), (30, 'wielkopolskie'), (32, 'zachodniopomorskie');

create table public.miejscowosci (
  id integer generated always as identity primary key,
  nazwa text not null,
  wojewodztwo_id smallint not null references public.wojewodztwa(id),
  powiat text not null,
  gmina text not null,
  rodzaj text,                        -- miasto / wieś
  teryt_simc text unique,
  nazwa_norm text generated always as (public.katalog_normalizuj(nazwa)) stored,
  unique (wojewodztwo_id, powiat, gmina, nazwa)
);

create index miejscowosci_woj_idx on public.miejscowosci (wojewodztwo_id);
create index miejscowosci_nazwa_norm_idx on public.miejscowosci (nazwa_norm);

-- Katalog firm -------------------------------------------------------------

create table public.biura_katalog (
  id bigint generated always as identity primary key,
  nazwa text not null,
  nazwa_prawna text,                  -- pełna nazwa z rejestru (KRS/CEIDG), jeśli znana
  kategoria_id smallint not null references public.kategorie(id),
  nip text unique check (nip ~ '^[0-9]{10}$'),
  regon text check (regon ~ '^([0-9]{9}|[0-9]{14})$'),
  krs text check (krs ~ '^[0-9]{10}$'),
  opis text,
  ulica text,
  kod_pocztowy text check (kod_pocztowy ~ '^[0-9]{2}-[0-9]{3}$'),
  miejscowosc_id integer references public.miejscowosci(id),  -- siedziba / główne biuro
  www text,
  telefon text,                       -- tylko numer firmowy
  email text,                         -- tylko adres firmowy
  zrodla text[] not null default '{}', -- np. {www, krs, osm}
  zrodlo_url text,
  data_pobrania date not null default current_date,
  aktywne boolean not null default true,
  nazwa_norm text generated always as (public.katalog_normalizuj(nazwa)) stored,
  ulica_norm text generated always as (public.katalog_normalizuj(ulica)) stored,
  utworzono timestamptz not null default now(),
  zaktualizowano timestamptz not null default now()
);

-- Brak duplikatów: NIP unikalny (wyżej), a bez NIP-u ta sama nazwa pod tym samym adresem.
create unique index biura_katalog_nazwa_adres_uq
  on public.biura_katalog (nazwa_norm, coalesce(miejscowosc_id, 0), coalesce(ulica_norm, ''));

create index biura_katalog_kategoria_idx on public.biura_katalog (kategoria_id);
create index biura_katalog_miejscowosc_idx on public.biura_katalog (miejscowosc_id);
create index biura_katalog_nazwa_trgm_idx on public.biura_katalog using gin (nazwa_norm extensions.gin_trgm_ops);

create or replace function public.katalog_ustaw_zaktualizowano()
returns trigger language plpgsql set search_path = '' as $$
begin
  new.zaktualizowano := now();
  return new;
end $$;

create trigger biura_katalog_zaktualizowano
  before update on public.biura_katalog
  for each row execute function public.katalog_ustaw_zaktualizowano();

-- Obszar działania: całe województwo (miejscowosc_id = null) albo konkretne miejscowości.
create table public.biura_obszar (
  id bigint generated always as identity primary key,
  biuro_id bigint not null references public.biura_katalog(id) on delete cascade,
  wojewodztwo_id smallint not null references public.wojewodztwa(id),
  miejscowosc_id integer references public.miejscowosci(id),
  zrodlo text
);

create unique index biura_obszar_uq
  on public.biura_obszar (biuro_id, wojewodztwo_id, coalesce(miejscowosc_id, 0));
create index biura_obszar_woj_idx on public.biura_obszar (wojewodztwo_id);
create index biura_obszar_miejscowosc_idx on public.biura_obszar (miejscowosc_id);

-- Spójność: miejscowość musi leżeć w podanym województwie.
create or replace function public.biura_obszar_sprawdz()
returns trigger language plpgsql set search_path = '' as $$
begin
  if new.miejscowosc_id is not null and not exists (
    select 1 from public.miejscowosci m
    where m.id = new.miejscowosc_id and m.wojewodztwo_id = new.wojewodztwo_id
  ) then
    raise exception 'Miejscowość % nie leży w województwie %', new.miejscowosc_id, new.wojewodztwo_id;
  end if;
  return new;
end $$;

create trigger biura_obszar_sprawdz
  before insert or update on public.biura_obszar
  for each row execute function public.biura_obszar_sprawdz();

-- Widok do filtrowania: jedna linia na biuro i obszar, z nazwami.
-- Filtr „obsługuje Katowice” = miejscowosc = 'Katowice' OR (caly_region AND wojewodztwo = 'śląskie').
create or replace view public.v_biura_katalog
with (security_invoker = true) as
select
  b.id, b.nazwa, k.nazwa as kategoria, b.nip, b.regon, b.krs, b.opis,
  b.ulica, b.kod_pocztowy, ms.nazwa as siedziba_miejscowosc,
  b.www, b.telefon, b.email,
  w.nazwa as obszar_wojewodztwo,
  mo.nazwa as obszar_miejscowosc,
  mo.powiat as obszar_powiat,
  (o.miejscowosc_id is null) as caly_region,
  b.zrodla, b.data_pobrania
from public.biura_katalog b
join public.kategorie k on k.id = b.kategoria_id
left join public.miejscowosci ms on ms.id = b.miejscowosc_id
left join public.biura_obszar o on o.biuro_id = b.id
left join public.wojewodztwa w on w.id = o.wojewodztwo_id
left join public.miejscowosci mo on mo.id = o.miejscowosc_id;

-- RLS: włączone, bez polityk -> anon i authenticated nie widzą nic.
alter table public.kategorie enable row level security;
alter table public.wojewodztwa enable row level security;
alter table public.miejscowosci enable row level security;
alter table public.biura_katalog enable row level security;
alter table public.biura_obszar enable row level security;

revoke all on public.v_biura_katalog from anon, authenticated;
