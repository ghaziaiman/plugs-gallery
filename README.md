# Plugs.jpeg — Galeri Google Drive

Laman galeri ala PicSpot untuk GitHub Pages. Ia tukar folder Google Drive jadi galeri yang boleh dikongsi dengan klien. Tiada server dan tiada yuran bulanan.

**Ciri-ciri:** grid masonry · lightbox (anak panah papan kekunci + swipe di telefon) · butang muat turun pada setiap gambar · muat turun semua (ZIP) · pilih beberapa gambar → ZIP · subfolder dipaparkan sebagai album · penjana link galeri.

---

## 1. Dapatkan Google API key (sekali sahaja, percuma)

1. Buka https://console.cloud.google.com/ dan cipta projek baru (contoh: `plugs-gallery`).
2. Pergi ke **APIs & Services → Library**, cari **Google Drive API**, kemudian klik **Enable**.
3. Pergi ke **APIs & Services → Credentials → Create credentials → API key**.
4. Klik pada key tersebut untuk sekat penggunaan (penting):
   - **Application restrictions → Websites**, tambah:
     - `https://USERNAME.github.io/*`
     - (jika guna domain sendiri) `https://galeri.plugs.my/*`
   - **API restrictions → Restrict key → Google Drive API**
5. Salin key dan tampal dalam `config.js` → `apiKey`.

> Key ini memang akan kelihatan dalam kod laman. Itu normal. Sekatan domain + Drive API sahaja yang melindunginya. Key ini cuma boleh baca fail yang sudah dikongsi secara awam.

## 2. Upload ke GitHub Pages

1. Cipta repo baru di GitHub (contoh: `galeri`).
2. Upload semua fail dalam folder ini (`index.html`, `style.css`, `app.js`, `config.js`, `.nojekyll`).
3. Pergi ke **Settings → Pages → Source: Deploy from a branch → `main` / root**, kemudian **Save**.
4. Selepas 1–2 minit, laman tersedia di `https://USERNAME.github.io/galeri/`.

**Domain sendiri (pilihan):** di **Settings → Pages → Custom domain**, isi `galeri.plugs.my`, kemudian tambah rekod DNS `CNAME galeri → USERNAME.github.io`.

## 3. Cara guna

1. Dalam Google Drive, klik kanan folder → **Share → General access: Anyone with the link (Viewer)**.
2. Buka `…/galeri/?admin`, masukkan PIN admin, tampal link folder, isi tajuk, kemudian klik **Jana link galeri**.
   Tandakan "Ingat peranti ini" supaya tak perlu masukkan PIN lagi di peranti tu. Klik **Kunci** untuk log keluar.
   Pelawat yang buka `…/galeri/` hanya nampak halaman jenama, tanpa penjana.
3. Hantar link itu kepada klien. Formatnya: `…/galeri/?f=FOLDER_ID&t=Tajuk`

Gambar yang ditambah atau dibuang dalam folder Drive akan terus dikemas kini dalam galeri.
Subfolder dipaparkan sebagai butang album.

## Tetapan (`config.js`)

| Tetapan | Fungsi |
|---|---|
| `apiKey` | Google API key |
| `brand` | Nama jenama di tab browser |
| `showGenerator` | `false` untuk sembunyikan borang penjana di halaman utama |
| `zipPartMB` | Saiz maksimum setiap ZIP (lalai 500 MB). Galeri besar dipecah kepada beberapa ZIP |
| `concurrency` | Bilangan gambar dimuat turun serentak |
| `contactUrl` / `contactLabel` | Butang hubungi di penjuru atas (contoh link WhatsApp) |

## Nota

- **ZIP dibina dalam browser klien.** Untuk galeri yang sangat besar (beberapa GB), browser akan minta kebenaran "download multiple files" untuk ZIP bahagian 2, 3 dan seterusnya. Klik **Allow**.
- Hanya fail gambar (`image/*`) yang dipaparkan. Fail lain dalam folder diabaikan.
- Format HEIC/RAW tetap boleh dimuat turun, tetapi pratonton bergantung kepada thumbnail Google Drive.
- Tiada perlindungan password. Sesiapa yang ada link boleh lihat galeri (sama macam link Drive itu sendiri).
