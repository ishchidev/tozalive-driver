# Navigatsiya sinov mezonlari

TZ v1.2, 13.2-bo'lim, 11-band: navigatsiya, noto'g'ri burilish, yo'nalishni qayta
hisoblash va qolib ketgan ko'chalarga qaytarish bo'yicha alohida sinov mezonlari.

Har mezon o'lchanadigan natija bilan yozilgan va ikki usuldan biri bilan tekshiriladi:

- **Avtotest** — `driver` papkasida `npm test`; ustunda test fayli va nomi.
- **Dala** — haqiqiy telefon va mashina bilan, pastdagi dala sinovi protokoli bo'yicha.

Raqamli chegaralar ilova kodidagi qiymatlar bilan bir xil. Kod o'zgarsa, shu hujjat
ham yangilanadi.

| Qiymat | Kodda | Qayerda |
|---|---|---|
| Yo'ldan chiqish masofasi | 50 m yoki GPS aniqligi × 1,5 (kattasi) | `src/lib/road-route.ts` → `offRouteLimit` |
| Yo'ldan chiqishni tasdiqlash | 5 soniya | `OFF_ROUTE_CONFIRM_MS` |
| Qayta hisoblash oralig'i | kamida 8 soniya | `src/lib/use-road-route.ts` → `REROUTE_MS` |
| Xatodan keyin qayta so'rash | 30 soniya | `RETRY_MS` |
| "Hozir buriling" | burilishga ~6 soniya, kamida 35 m | `src/lib/nav-voice.ts` |
| Oldindan ogohlantirish | burilishga ~30 soniya, kamida 250 m | `src/lib/nav-voice.ts` |
| Ko'chaga yetdi | ko'chadan 30 m ichida | `src/lib/street-guide.ts` |
| Ko'cha tugadi | 80 % i o'tilgan (15 m li namunalar, 22–35 m radius) | `src/lib/street-guide.ts` |
| Ko'cha qoldi | boshqa ko'chada ≥ 4 namuna (~60 m) yoki uning yarmi, va maqsaddan 150 m uzoqlashgan | `src/lib/street-guide.ts` |
| Ko'chalar hisobini saqlash | muhim o'zgarishda darhol, aks holda 15 soniyada bir; fonga o'tganda | `src/lib/use-street-guide.ts` → `SAVE_MS` |
| GPS yo'l ko'rsatishda | har 1 soniya, eng aniq rejim | `src/lib/use-my-location.ts` |

## Sinov sharoiti

- Ilovaning `expo-audio` va `expo-speech` modullari bor native build'i (Expo Go emas).
- Telefon GPS yoqilgan, joylashuvga ruxsat berilgan, ovoz yoqilgan.
- Til — o'zbekcha (boshqa tillar E bo'limida alohida).
- Mahalla ichidagi sinovlar uchun mahallada ko'chalar chizilgan va tasdiqlangan bo'lishi kerak.

## A. Yo'l ko'rsatish va ovoz

| Kod | Sharoit va harakat | Kutilgan natija | Tekshirish |
|---|---|---|---|
| N-01 | Shaharda 30–50 km/soat, oldinda chapga burilish | Bir marta "Uch yuz metrdan keyin chapga buriling" (burilishga 250–380 m qolganda); bir marta "Hozir chapga buriling" (35–60 m qolganda) | Avtotest `nav-voice` → "shaharda: oldindan bir marta…"; Dala |
| N-02 | Trassada ≥ 60 km/soat, oldinda o'ngga burilish | Ketma-ket: "Ikki kilometrdan keyin…", "Bir kilometrdan keyin…", "Hozir o'ngga buriling" — har biri bir marta | Avtotest `nav-voice` → "trassada…"; Dala |
| N-03 | Ikki burilish ketma-ket | Har burilish o'z ogohlantirishini oladi; bitta manevr 3 martadan ko'p aytilmaydi | Avtotest `nav-voice` → "ketma-ket ikki burilish…" |
| N-04 | Burilish oldingisidan 30 m da | Faqat "Hozir…" aytiladi (oldindan ogohlantirishsiz) | Avtotest `nav-voice` → "qisqa qadam…" |
| N-05 | To'g'ri yurish, ko'cha nomi almashishi | Hech narsa aytilmaydi | Avtotest `nav-voice` → "to'g'ri yurish aytilmaydi" |
| N-06 | Yo'l tirbandlik sababli yangilandi, burilish o'sha | Aytilgan ogohlantirish takrorlanmaydi | Avtotest `nav-voice` → "yangi marshrut…" |
| N-07 | Har ovozli ko'rsatma paytida ekranga qarash | Tepadagi burilish kartasi ovoz bilan bir xil yo'nalish va masofani ko'rsatadi | Dala |
| N-08 | "Yo'l ko'rsatish" tugmasi bosilmagan, yo'l aniq | Ovoz baribir ishlaydi (haydovchi ekranga qaramasdan eshitadi) | Dala |
| N-09 | Mahalla hududiga kirish | Bir marta "Hududga yetib keldingiz. Ishni boshlashingiz mumkin." | Dala |

## B. Noto'g'ri burilish va yo'nalishni qayta hisoblash

| Kod | Sharoit va harakat | Kutilgan natija | Tekshirish |
|---|---|---|---|
| N-10 | Ko'rsatilgan burilishdan atayin boshqa tomonga burilish, 30–40 km/soat | Burilgandan keyin ≤ 15 soniyada bir marta "Siz yo'ldan chiqdingiz. Yangi yo'l tuzilmoqda." | Avtotest `road-route` → "wrong turn: 60 m off…", `nav-voice` → "yo'ldan chiqish…"; Dala |
| N-11 | N-10 dan keyin, internet bor | "Yo'ldan chiqdingiz" aytilgandan keyin ≤ 15 soniyada ekranda yangi yo'l; keyingi burilish yangi yo'l bo'yicha aytiladi | Dala |
| N-12 | Yo'lda yonma-yon qatorga o'tish, 30 m gacha chetga chiqish | Xabar yo'q, yo'l qayta hisoblanmaydi | Avtotest `road-route` → "wrong turn: 60 m off…" (30 m holati); Dala |
| N-13 | GPS aniqligi yomon (≥ 40 m, baland binolar, tog') | Chegara aniqlikka qarab kengayadi (60 m aniqlikda — 90 m); soxta "yo'ldan chiqdingiz" yo'q | Avtotest `road-route` → "poor GPS accuracy…"; Dala |
| N-14 | GPS bitta nuqtada 100 m sakraydi, keyin joyiga qaytadi | Xabar yo'q (5 soniya tasdiqlash) | Dala |
| N-15 | Yo'ldan qayta-qayta chiqish (45 soniya ichida ikki marta) | "Yo'ldan chiqdingiz" 45 soniya ichida takrorlanmaydi | Avtotest `nav-voice` → "yo'ldan chiqish…" |
| N-16 | Internet yo'q paytda yo'ldan chiqish | Ilova yiqilmaydi, eski yo'l ekranda qoladi; internet qaytgach ≤ 30 soniyada yangi yo'l | Dala |

## C. Mahalla ichida ko'chalar tartibi

| Kod | Sharoit va harakat | Kutilgan natija | Tekshirish |
|---|---|---|---|
| N-17 | Ishni boshlash | Maqsad — eng yaqin o'tilmagan ko'cha; xaritada sariq; kirish — yaqin uchidan; tepada "Keyingi ko'cha: <nom>", panelda masofa | Avtotest `street-guide` → "eng yaqin ko'chadan boshlaydi…"; Dala |
| N-18 | Maqsad ko'chaga borish | Kirish nuqtasigacha yo'l chiziladi va burilishlar ovozda aytiladi (A bo'limi qoidalari) | Dala |
| N-19 | Maqsad ko'chaga 30 m yaqinlashish | Bir marta "Ko'chaga yetdingiz. Ko'cha oxirigacha yuring."; karta "Ko'cha bo'ylab yuring" | Avtotest `street-guide` → "eng yaqin ko'chadan boshlaydi…" (enter) |
| N-20 | Ko'chaning 80 % ini o'tish | Bir marta "Ko'cha tugadi. Keyingi ko'chaga yuring."; keyingi ko'cha sariq | Avtotest `street-guide` → "eng yaqin ko'chadan boshlaydi…" (next:done) |
| N-21 | Ko'cha serverda bajarilgan (GPS yoki qo'lda) | Maqsad qilinmaydi; belgi olib tashlansa — yana maqsad bo'ladi | Avtotest `street-guide` → "server belgilagan ko'cha…" |
| N-22 | Haqiqiy mahalla (Yoshlik, 19 ko'cha), ko'rsatmaga amal qilish | 19 ko'chaning hammasi o'tiladi, 0 soxta "qoldi" | Avtotest `street-guide` → "haqiqiy mahalla: ko'rsatmaga amal qilinsa…" |
| N-23 | N-22, GPS ±8 m xato bilan | 0 soxta "qoldi", hammasi o'tiladi | Avtotest `street-guide` → "haqiqiy mahalla: GPS ±8 m…" |

## D. Qolib ketgan ko'chalar va ularga qaytarish

| Kod | Sharoit va harakat | Kutilgan natija | Tekshirish |
|---|---|---|---|
| N-24 | Maqsad ko'chaga kirmay, boshqa ko'chada ishlash | Bir marta "Diqqat! Bitta ko'cha qolib ketdi. Keyin unga qaytasiz."; o'sha ko'cha xaritada to'q sariq; panelda "1 ta ko'cha qolib ketdi" | Avtotest `street-guide` → "ko'chani tashlab boshqasiga ketsa…"; Dala |
| N-25 | Maqsadga boriladigan yo'l boshqa mahalla ko'chasi bo'ylab | "Qoldi" aytilmaydi | Avtotest `street-guide` → "maqsadga borish yo'li…" |
| N-26 | Boshqa ko'chani kesib o'tish | O'sha ko'chada ishlagan hisoblanmaydi, "qoldi" yo'q | Avtotest `street-guide` → "ko'chani kesib o'tish…" |
| N-27 | Ko'chaning ≥ 50 % ini o'tib, keyingisiga o'tish | Ogohlantirish yo'q (yakuniy hukm — server tekshiruvi) | Avtotest `street-guide` → "ko'pi o'tilgan ko'chadan…" |
| N-28 | Haydovchi ishlayotgan ko'cha tugadi | Maqsad — qolib ketgan ko'cha; bir marta "Endi qolib ketgan ko'chaga qayting."; unga yo'l chiziladi | Avtotest `street-guide` → "ko'chani tashlab…", "haqiqiy mahalla: tashlab ketilgan…" |
| N-29 | Qolib ketgan ko'cha o'tildi | Panel va xaritadan "qoldi" belgisi yo'qoladi | Avtotest `street-guide` → "ko'chani tashlab…" (skipped = []) |
| N-30 | Barcha ko'chalar o'tildi | Bir marta "Barcha ko'chalar o'tildi. Ishni yakunlashingiz mumkin." | Avtotest `street-guide` → "ko'chani tashlab…" (all_done) |
| N-30a | Ko'cha qolib ketgandan keyin ilova majburan yopiladi (yoki telefon qayta yuklanadi) va ochiladi | Maqsad, qolib ketgan ko'cha (to'q sariq, panelda soni) va o'tilgan qismlar saqlanadi; ochilganda soxta gap aytilmaydi; o'tilgan ko'chalar qayta maqsad bo'lmaydi | Avtotest `street-guide` → "qayta ochilganda: o'tilganlar…", `use-street-guide` → "saqlangan holat tiklanadi…"; Dala |
| N-30b | Ish davomida ilova fonga o'tadi | Holat darhol saqlanadi; o'tilgan qismlardan ko'pi bilan oxirgi 15 soniyasi yo'qolishi mumkin (faqat ilova fonda emas, to'satdan o'chganda) | Avtotest `use-street-guide` → "holat saqlanadi…" |

## E. Ovoz sozlamalari va muhit

| Kod | Sharoit va harakat | Kutilgan natija | Tekshirish |
|---|---|---|---|
| N-31 | Internet o'chiq (samolyot rejimi), mahalla ichida | O'zbekcha ovoz (ko'cha xabarlari, "yo'ldan chiqdingiz") ishlaydi — oldindan yozilgan | Avtotest `nav-voice` → "har ovoz bo'lagining nomi yagona…"; Dala |
| N-32 | Til ruscha yoki inglizcha | Ko'rsatmalar telefon sintezatorida shu tilda aytiladi | Dala |
| N-33 | "Ovozsiz" tugmasi bosiladi, ilova yopib ochiladi | Ovoz jim; tugma "Ovozsiz" holatida qoladi | Dala |
| N-34 | iPhone jim rejimda; telefonda musiqa yoki radio chalinmoqda | Ko'rsatma eshitiladi; musiqa ovozi gap paytida pasayadi va keyin qaytadi | Dala |
| N-35 | Ekrandan chiqish (orqaga, bosh sahifa) | Ovoz darhol to'xtaydi | Dala |
| N-36 | Ikki gap bir vaqtda kerak ("Ko'cha tugadi" va burilish) | Gaplar ustma-ust tushmaydi, navbat bilan aytiladi; "Hozir…" va "Yo'ldan chiqdingiz" navbatni kutmaydi | Dala |

## Dala sinovi protokoli

Uch hududda o'tkaziladi: **shahar** (masalan, Termiz), **qishloq** (tuman markazidan
tashqaridagi mahalla) va **tog'li** (Boysun yoki Sariosiyo). Har hududda:

1. Garajdan mahallagacha kamida 5 km va kamida 5 ta burilishli yo'l (A bo'limi).
2. Yo'lda 3 marta atayin noto'g'ri burilish (N-10, N-11), 1 marta qator almashtirish (N-12).
3. Yo'lda 5 daqiqa samolyot rejimi va unda bitta noto'g'ri burilish (N-16).
4. Mahallada kamida 10 ta ko'cha bo'yicha ko'rsatmaga amal qilish (C bo'limi).
5. Bitta ko'chani atayin tashlab ketish, keyin ilovani majburan yopib ochish (N-30a) va qaytish (N-24, N-28).
6. Mahalla ichida 5 daqiqa samolyot rejimi (N-31).
7. Ovozni o'chirish va qayta yoqish (N-33); musiqa yoqilgan holda 2 ta burilish (N-34).

Sinovchi hamrohi har holatni yozib boradi; telefon ekrani yozib olinadi
(Android'da `adb shell screenrecord` yoki tizim yozuvi), ovoz eshitilishi uchun.

### Qayd etish jadvali

| № | Vaqt | Hudud | Mezon | Harakat | Kutilgan | Haqiqiy | O'tdi |
|---|---|---|---|---|---|---|---|
| 1 | | | N-10 | | | | |

### Qabul qilish chegarasi

- Barcha avtotestlar o'tadi (`npm test`, 0 ta xato).
- Burilish ogohlantirishlari: har hududda kamida 90 % burilish N-01/N-02 oynasida aytiladi.
- Noto'g'ri burilishlar: 100 % i 15 soniya ichida aniqlanadi; yangi yo'l 15 soniya ichida (internet bor).
- Soxta "qoldi": shahar va qishloqda 0 ta; tog'li hududda mahalla bo'yicha ko'pi bilan 1 ta.
- Haqiqiy tashlab ketilgan ko'cha: 100 % aniqlanadi va unga qaytariladi.
- Ovoz sozlamalari (E bo'limi): hammasi o'tadi.

## Hozirgi cheklovlar

Bu bandlar mezonlar bilan solishtirilganda ma'lum bo'lgan kamchiliklar:

1. **Internetsiz burilishma-burilish yo'l yo'q.** Yo'l Google yoki OSRM serverida
   hisoblanadi. Internet bo'lmasa, eski yo'l qoladi; mahalla ichidagi ko'cha xabarlari
   va qolib ketgan ko'chalar hisobi internetsiz ishlaydi. TZ'dagi to'liq offline
   navigatsiya uchun telefonda oflayn yo'l tarmog'i kerak (alohida ish).
2. **Yo'l serveri.** Google kalitida Routes API yopiq; hozir OSRM'ning ochiq demo
   serveri ishlatiladi (1,5–5 soniya, cheklangan). Ishlab chiqarish uchun o'z OSRM
   serverimiz kerak — aks holda N-11 chegarasi buzilishi mumkin.
3. **Vaqt koeffitsienti** (OSRM × 1,4) bitta marshrutda moslangan.
4. **Native build hali telefonda sinalmagan** — E bo'limi va barcha "Dala" mezonlari
   ochiq.
