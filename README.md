# jikan-rest-js

Versi JavaScript (Express + SQLite) pengganti [jikan-rest](https://github.com/jikan-me/jikan-rest) — dibuat karena `api.jikan.moe` down.

## Arsitektur sumber data (hybrid, 3 lapis)

Karena Jikan API down, server ini **tidak proxy** ke Jikan lagi. Untuk tiap
request, urutan sumber datanya:

1. **API resmi MyAnimeList v2** (`api.myanimelist.net/v2`) — dipakai untuk
   anime/manga: detail by ID, search, ranking (top), season. Ini yang paling
   stabil & legal karena memang API resmi MAL, tapi field-nya lebih terbatas
   dari Jikan (tidak ada `favorites`, `producers`, `licensors`, `themes`,
   `demographics`). Butuh **Client ID gratis**, daftar di
   https://myanimelist.net/apiconfig (app type: "other", tidak perlu redirect
   URI untuk endpoint read-only ini). Isi ke `.env` → `MAL_CLIENT_ID`.
2. **Scraping HTML myanimelist.net** — fallback otomatis kalau API resmi
   gagal (Client ID belum diisi, rate limit, endpoint yang memang tidak ada
   di API resmi seperti characters/people/clubs/reviews/dst).
3. **501 Not Implemented** — untuk endpoint yang belum ada scraper-nya sama
   sekali (lihat daftar di bawah). Jujur mengembalikan error jelas, bukan
   pura-pura jalan.

Semua hasil dari sumber manapun **dinormalisasi ke bentuk skema mirip Jikan
v4** (`mal_id`, `title`, `score`, `genres: [{mal_id,name,...}]`, dst) supaya
konsisten dipakai — lihat `src/official/normalize.js` untuk mapping
API resmi → skema ini, dan `src/scrape/parsers/*.js` untuk hasil scraping.

## Endpoint yang sudah jalan

| Endpoint | Sumber utama | Fallback |
|---|---|---|
| `GET /v4/anime/:id`, `/full` | API resmi | scrape `myanimelist.net/anime/:id` |
| `GET /v4/anime?q=...` | API resmi | scrape `anime.php?q=...` |
| `GET /v4/manga/:id`, `/full` | API resmi | scrape `myanimelist.net/manga/:id` |
| `GET /v4/manga?q=...` | API resmi | scrape `manga.php?q=...` |
| `GET /v4/top/anime`, `/top/manga` | API resmi (`/anime/ranking`, `/manga/ranking`) | — |
| `GET /v4/seasons/now`, `/v4/seasons/:year/:season` | API resmi (`/anime/season/...`) | — |
| `GET /v4/characters/:id`, `/full` | scrape (tidak ada di API resmi) | — |
| `GET /v4/characters?q=...` | scrape `character.php?q=...` | — |
| `GET /v4/people/:id`, `/full` | scrape (tidak ada di API resmi) | — |
| `GET /v4/people?q=...` | scrape `people.php?cat=person&q=...` | — |
| `GET /v4/genres/anime`, `/genres/manga` | tabel statis (di memori, tidak perlu request) | — |

## Endpoint yang BELUM ada scraper-nya (balas 501)

episodes, characters-per-anime, staff, pictures, statistics, reviews,
recommendations, relations, themes, external, streaming, news, forum,
videos, moreinfo, userupdates (anime & manga), clubs, magazines, producers,
random, watch, schedules, seasons archive/upcoming, dan users (selain lewat
API resmi yang cuma bisa `@me` + OAuth, di luar scope Client-ID-saja).

Kalau butuh salah satu ini, kasih tahu saya endpoint mana yang prioritas —
saya tulis scraper-nya. Struktur `src/scrape/parsers/*.js` sudah ada
contohnya (anime.js, manga.js, character.js, dll).

## ⚠️ Catatan penting soal parser scraping

Saya **tidak punya akses ke myanimelist.net** dari lingkungan saya (baik
lewat bash maupun fetch HTML mentah), jadi selector CSS di
`src/scrape/parsers/*.js` ditulis berdasarkan pengetahuan saya tentang
struktur HTML MAL yang mungkin sedikit meleset dari markup live saat ini.
Saya sudah validasi **logika parsing**-nya pakai mock HTML tiruan
(lihat hasil test sebelumnya) — tapi field/selector yang salah baru akan
ketahuan kalau dites langsung ke myanimelist.net asli. Kalau ada field yang
kosong/salah setelah kamu jalankan live, kirim contoh HTML halamannya (atau
screenshot elemen yang relevan) dan saya perbaiki selector-nya.

Karena API resmi jadi sumber utama untuk anime/manga (bagian tersibuk),
risiko ini jadi lebih kecil — scraping cuma fallback + dipakai penuh untuk
characters/people yang memang tidak tersedia di API resmi.

## Karakter: semua field diverifikasi lewat HTML halaman live (bukan tebakan lagi)

Awalnya beberapa field (`about`, `nicknames`, `favorites`, `anime`/`manga`
dengan `role`, `voices`) ditulis berdasarkan dugaan struktur MAL. Setelah
dites pakai HTML halaman karakter live sungguhan (`character/152119/Rin_Shima`),
ketemu beberapa hal yang ternyata beda dari dugaan awal, sudah diperbaiki:

- **`name`/`name_kanji`**: dari `<h2 class="normal_header">` — formatnya
  `"Nama (Kanji)"`, contoh: `"Rin Shima (志摩 リン)"`.
- **`nicknames`**: **bukan** dari halaman `<h2>` atau baris "Also Known
  As:" seperti dugaan awal — nickname aslinya nempel di `<h1>` judul
  halaman dalam tanda kutip, contoh: `<h1><strong>Rin "Shimarin"
  Shima</strong></h1>`. Semua teks berkutip di situ diambil jadi array
  `nicknames`.
- **`about`**: **bukan** di dalam elemen `<td>` manapun seperti dugaan
  awal — teks polos langsung sebagai sibling node setelah `</h2>`, dipisah
  `<br>`, dan berhenti begitu ketemu elemen pertama yang bukan `<br>`
  (biasanya `<div>` iklan). Parser jalan-jalan di sibling node mentah,
  bukan pakai selector CSS untuk ini.
- **`favorites`**: diambil dari regex `"Member Favorites: 6,100"` di teks
  body halaman (bukan dari elemen spesifik — teksnya nempel bebas di `<td>`
  tanpa wrapper sendiri, jadi selector berbasis elemen tidak reliable).
- **`anime`/`manga`**: masing-masing dari heading
  `div.character-anime`/`div.character-manga` diikuti SATU `<table>` berisi
  semua entri, tiap baris punya role (`Main`/`Supporting`) di `<small>`.
  Bentuknya sekarang persis skema Jikan: `{role, anime: {mal_id, url,
  images, title}}` (bukan array flat seperti versi sebelumnya).
- **`voices`**: heading `"Voice Actors"` diikuti tabel **terpisah per
  voice actor** (bukan satu tabel banyak baris) — tiap tabel isinya foto +
  `<a>Nama</a>` + `<small>Bahasa</small>`.
- **`images`**: gambar profil karakter diambil dari
  `<meta property="og:image">` (bukan `<img itemprop="image">` yang
  ternyata tidak ada di halaman karakter) — hasilnya full resolution,
  bukan thumbnail kecil. Varian jpg/webp + small/large untuk gambar
  anime/manga/orang diturunkan dari pola URL CDN MAL yang dikonfirmasi
  stabil: hapus prefix resize `/r/WxH/`, ganti ekstensi, tambah sisipan
  `t`/`l` sebelum ekstensi untuk small/large.

Semua ini sudah dites ujung-ke-ujung (parser + route) dan hasilnya cocok
field-per-field dengan skema `CharacterResource::toArray()` Jikan asli.

## Search karakter: full data (bukan preview) + cache per-karakter

Sesuai `CharacterResource::toArray()` Jikan yang sebenarnya, `/v4/characters?q=`
**tidak** cuma balikin preview ringan (nama+gambar) — tiap hasil di-enrich
jadi objek lengkap: `mal_id, url, images, name, name_kanji, nicknames,
favorites, about, anime, manga, voices`. Caranya: tiap ID hasil pencarian
di-scrape halaman detailnya juga (lewat cache SQLite yang **sama persis**
dengan yang dipakai `GET /characters/:id`) — jadi:
- Search & lookup langsung saling isi cache satu sama lain (search bikin
  `/characters/:id` jadi HIT tanpa fetch ulang, dan sebaliknya).
- **Ini lambat di percobaan pertama**: sampai `limit` fetch tambahan ke MAL
  per search, masing-masing kena jeda `SCRAPE_MIN_DELAY_MS` (default 2 detik).
  Karena itu default `limit` untuk endpoint ini **10** (bukan 25 seperti
  Jikan asli — Jikan ngerjain enrichment ini sebagai background job, kita
  ngerjain langsung pas request), maks bisa diminta sampai 25 lewat
  `?limit=`.
- Kalau satu karakter gagal di-scrape (404/dsb), search **tidak gagal
  total** — hasil itu tetap muncul pakai data seadanya dari halaman
  pencarian + field `_enrich_error` sebagai penanda.

`voices`, `about`, `nicknames`, dan `favorites` sudah diverifikasi lewat
HTML halaman karakter live (lihat bagian "Karakter: semua field
diverifikasi" di atas) — bukan heuristik kasar lagi.

### MAL pakai 2 layout HTML berbeda untuk halaman search yang sama

Dikonfirmasi dari HTML live `character.php?cat=character&q=...`: MAL
merender **layout berbeda** tergantung parameter `show`:
- Halaman 1 (tanpa `show`): card grid `div.box-unit5` — ada `favorites`,
  tidak ada daftar anime/manga di listing-nya.
- Halaman 2+ (`show=50`, `show=100`, ...): tabel klasik `tr > td.borderClass`
  — ada daftar `anime`/`manga` di listing, tidak ada `favorites`.

Parser `parseCharacterSearch` mencoba dua-duanya dan menggabungkan hasilnya
(lalu tetap di-enrich lagi lewat halaman detail masing-masing seperti
dijelaskan di atas, jadi perbedaan layout listing ini sebenarnya tidak
terlalu berasa di response akhir).

## Instalasi & Menjalankan

```bash
npm install
cp .env.example .env
```

Edit `.env`, minimal isi:
```
MAL_CLIENT_ID=isi_client_id_dari_myanimelist.net/apiconfig
```

```bash
npm start
```

Contoh:
```
GET http://localhost:8080/v4/anime/1/full
GET http://localhost:8080/v4/anime?q=naruto
GET http://localhost:8080/v4/top/anime?filter=airing
GET http://localhost:8080/v4/seasons/now
GET http://localhost:8080/v4/characters/1
```

Response punya field `_source` (`"official_api"` atau `_scraped: true`)
supaya kamu tahu data itu datang dari mana. Header `X-Cache: HIT/MISS`
menunjukkan apakah kena cache SQLite.

## Anime, Manga, People: diverifikasi lewat HTML live + source code Jikan asli

Dites pakai HTML halaman live (Yuru Camp anime & manga, Nao Touyama person,
plus 6 halaman search anime/manga/people) dan dicocokkan sama source code
model Jikan asli (`Anime.php`, `Manga.php`, `Person.php`, `Character.php`)
yang nunjukin nama field & skema `toSearchableArray()`/`toArray()` persis.
Ketemu & diperbaiki:

- **`rank` kebaca ratusan ribu** — label "Ranked:" nyimpen footnote
  (`<sup>2</sup>` + div penjelasan "based on the top anime page...") di
  DALAM blok yang sama, ikut kebaca jadi satu string terus digabung jadi
  angka ngaco. Diperbaiki di `readInfoPanel` (helper generik, otomatis
  benerin semua field lain yang punya pola serupa).
- **"None found, add some"** (placeholder MAL buat field kosong kayak
  Licensors) ke-parse jadi entry beneran. Sekarang link ke `dbchanges.php`
  selalu di-skip.
- **`broadcast`** sekarang di-parse jadi `{day, time, timezone, string}`
  (bukan cuma string mentah) — persis kayak `Anime::adaptBroadcastValue()`.
- **`relations`** pindah dari struktur tabel lama yang udah gak ada
  (`table.anime_detail_related_anime`) ke `table.entries-table` yang
  sebenarnya dipakai sekarang — termasuk entry yang disembunyiin di balik
  tombol "More related entries".
- **Title & synopsis beda struktur total antara anime vs manga**: anime
  pakai `<h1 class="title-name"><strong>`, manga pakai
  `<h1><span itemprop="name">` (dan h1-nya manga ada form edit nempel di
  dalemnya — kalo diambil mentah-mentah ikut kebawa!). Synopsis anime di
  `<p itemprop="description">`, manga di `<span>` bukan `<p>`. Sekarang ada
  helper `extractTitle()`/`extractSynopsisRaw()` yang nyoba kedua pola.
- **Person: `Family name` & `Website` gak punya wrapper div** (field lain
  kayak `Given name`/`Birthday` iya) — jadi `readInfoPanel` yang cuma nyari
  `.spaceit_pad`/`.spaceit` gak bakal nemu. Ada helper `bareSpanValue()`
  khusus buat pola ini.
- **Person: field API-nya di-rename dari nama model internal** — persis
  pola yang udah kekonfirmasi di `Character.php`
  (`animeography`→`anime`). Jadi `voice_acting_roles`→**`voices`**,
  `anime_staff_positions`→**`anime`**, `published_manga`→**`manga`**,
  `member_favorites`→**`favorites`**. `birthday` sekarang ISO datetime,
  bukan string mentah.
- **Search anime/manga/people/character sama-sama punya bug "link gambar
  ke-anggep link nama"** (link `/anime/{id}` PERTAMA di tiap baris cuma
  bungkus gambar, teks kosong) — semuanya diperbaiki dengan filter ke link
  yang teksnya gak kosong.
- **MAL pakai 2 layout HTML berbeda buat halaman search yang sama**,
  tergantung parameter `show` — tapi urutannya KEBALIK antara character
  (page1=card, page2=table) vs anime/manga (page1=table, page2=card) pada
  sample yang dites. Makanya semua parser search sekarang nyoba DUA-duanya
  sekaligus, gak nebak dari nomor halaman.
- **`/v4/people` search** yang tadinya 501 sekarang jalan (scrape
  `people.php?cat=person&q=`).
- **Person `manga` (published manga)** — awalnya kosong karena sample
  pertama (Nao Touyama, seiyuu) gak punya manga credit. Dilengkapi setelah
  dites pakai halaman Makoto Shinkai (sutradara + penulis manga Kimi no Na
  wa) — polanya sama persis kayak `anime` (staff positions), cuma beda
  tabel (`table.js-table-people-manga`) dan link ke `/manga/`. 19 entri
  manga ter-parse benar (role "Story", gambar, url, judul).

## Search anime/manga/people juga full data sekarang + auto-redirect single-match

Sama kayak character search: `/v4/anime`, `/v4/manga`, dan `/v4/people`
sekarang **enrich tiap hasil pencarian jadi record lengkap** (genres,
synopsis, score, relations, studios, dst untuk anime/manga; given_name,
birthday, about, voices/anime/manga untuk people) — bukan cuma preview
nama+gambar. Caranya sama: tiap hasil di-fetch halaman detailnya lewat
fungsi cache yang **sama persis** dengan yang dipakai `/anime/:id`,
`/manga/:id`, `/people/:id` — jadi search & lookup langsung saling isi
cache satu sama lain.

**Auto-redirect kalau hasilnya cuma 1**: dikonfirmasi dari perilaku MAL
asli — kalau query search cuma cocok ke satu entry, MAL langsung
**redirect (302)** ke halaman detail-nya, bukan nampilin halaman list.
`fetchMalPage()` (di `httpClient.js`) sekarang balikin URL final setelah
redirect diikuti, dan `detailRedirectId()` (di `scrapeProxy.js`) deteksi
apakah itu ternyata halaman detail (bukan halaman search) lalu ambil
mal_id-nya. Hasilnya: search dengan 1 match balikin array isi 1 record
lengkap, persis kayak yang beneran dilakuin Jikan/MAL.

Default `limit` untuk `/v4/anime`, `/v4/manga`, `/v4/people` diturunkan ke
**10** (maks 25 lewat `?limit=`) — alasan sama kayak character search:
tiap hasil butuh 1 fetch tambahan + jeda `SCRAPE_MIN_DELAY_MS`. Kalau satu
hasil gagal di-enrich, search tetap jalan untuk sisanya (fallback ke data
seadanya + `_enrich_error`).

## Kalau belum daftar Client ID dulu

Server tetap jalan — semua request anime/manga otomatis fallback ke
scraping HTML (lebih lambat & lebih rapuh, tapi jalan). `MAL_CLIENT_ID`
kosong akan langsung skip ke fallback tanpa buang waktu nge-hit API resmi.

## Rate limiting & sopan santun ke MAL

- API resmi: jeda `OFFICIAL_MIN_DELAY_MS` (default 350ms) antar request.
- Scraping HTML: jeda `SCRAPE_MIN_DELAY_MS` (default 2000ms) + retry dengan
  backoff kalau kena 429/503. **Jangan diturunin terlalu agresif** — MAL
  bisa block IP kalau scraping kenceng.

## Cache SQLite

Satu tabel `cache`, gaya JSON blob (kolom `body` berisi hasil JSON yang
sudah dinormalisasi — bukan HTML mentah), TTL per kategori diatur di
`.env` (`CACHE_TTL_*`). Kelola lewat:

```bash
npm run purge-cache            # hapus yang expired
npm run purge-cache all        # hapus semua
npm run purge-cache /anime     # hapus prefix tertentu
```

## Struktur

```
src/
  config.js
  db.js                    # SQLite, tabel `cache`
  cacheHandler.js           # cache-or-fetch generik
  official/
    client.js               # fetch ke api.myanimelist.net/v2 + X-MAL-CLIENT-ID
    normalize.js             # official schema -> skema mirip Jikan
    fields.js                # daftar `fields` param per endpoint
  scrape/
    httpClient.js            # fetch HTML MAL + rate limit + retry
    parseHelpers.js          # helper cheerio umum
    genres.js                # tabel genre/theme statis
    scrapeProxy.js           # cachedScrape() + notImplemented() + firstSuccess()
    parsers/
      anime.js, manga.js, character.js, person.js, search.js, top.js, season.js
  routes/
    anime.js, manga.js, top.js, schedulesSeasons.js, characters.js,
    people.js, misc.js, clubs.js, random.js, recommendationsReviews.js,
    users.js, watch.js, index.js
  cli/purge-cache.js
```

## Catatan

- Unofficial project, tidak berafiliasi dengan MyAnimeList.
- Field API resmi ≠ field Jikan 100% — beberapa data (favorites, producers,
  licensors, themes, demographics anime) memang tidak diekspos API resmi
  MAL, jadi selalu `null`/`[]` walau sumbernya `official_api`.
# jikan-js
# jikan-js
