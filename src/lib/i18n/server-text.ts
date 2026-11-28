// Backend xatolari o'zbekcha keladi. Ma'lum matnlar tanlangan tilga o'giriladi,
// noma'lumi o'zgarmay qaytadi. Yangi xabar qo'shilsa — shu ro'yxatga ham qo'shing.
type Lang = 'uz' | 'ru' | 'en';

// Apostrof va tire backend'da har xil belgida yozilgan — hammasi bir xil sanaladi.
const APOSTROPHE = "['‘’ʻʼ`´]";
const DASH = '[—–-]';
const re = (source: string): RegExp =>
  new RegExp(`^${source.replace(/'/g, APOSTROPHE).replace(/ — /g, ` ${DASH} `)}$`);

/** [o'zbekcha namuna, ruscha, inglizcha]; `$1` — ushlangan qiymat. Aniq namuna umumiysidan oldin. */
const RULES: [RegExp, string, string][] = [
  // ── Dispetcher topshiriqlari ──
  [re('Topshiriq topilmadi\\.?'), 'Задание не найдено', 'Task not found'],
  [re('Topshiriq bekor qilingan\\.?'), 'Диспетчер отменил это задание', 'The dispatcher cancelled this task'],
  [re('Topshiriq allaqachon bajarilgan\\.?'), 'Задание уже выполнено', 'This task is already done'],
  [re('Fayl topilmadi\\.?'), 'Файл не найден', 'File not found'],

  // ── Ish sessiyasi ──
  [re('Ish sessiyasi topilmadi\\.?'), 'Работа не найдена', 'Job not found'],
  [re('Bu ish sessiyasi sizniki emas\\.?'), 'Это не ваша работа', 'This job is not yours'],
  [re('Ish sessiyasi allaqachon yopilgan\\.?'), 'Эта работа уже закрыта', 'This job is already closed'],
  [re('(?:Ish sessiyasi|Sessiya) allaqachon yakunlangan\\.?'), 'Эта работа уже закончена', 'This job is already finished'],
  [
    re('Ish sessiyasi eskirgan va yopildi\\. Bugungi ishni qaytadan boshlang\\.?'),
    'Это старая работа, она закрыта. Начните сегодняшнюю работу заново.',
    'This job is old and was closed. Start today’s job again.',
  ],
  [
    re('Boshqa mahallada faol ish sessiyasi bor: (.+)\\. Avval uni yakunlang\\.?'),
    'У вас идёт работа в другой махалле: $1. Сначала закончите её.',
    'You have an active job in another mahalla: $1. Finish it first.',
  ],
  [
    re("Sessiyani boshlab bo'lmadi, qayta urinib ko'ring\\.?"),
    'Не удалось начать работу, попробуйте ещё раз',
    'Could not start the job, try again',
  ],
  [
    re("(.+) bugun jadvalda yo'q — ishni boshlab bo'lmaydi\\.?"),
    'Махалли $1 нет в графике на сегодня, работу начать нельзя.',
    '$1 is not in today’s schedule, so the job cannot start.',
  ],
  [
    re("(.+) xaritada belgilanmagan — ishni boshlab bo'lmaydi\\. Dispetcherga murojaat qiling\\.?"),
    'Махалли $1 нет на карте, работу начать нельзя. Обратитесь к диспетчеру.',
    '$1 is not on the map, so the job cannot start. Contact the dispatcher.',
  ],
  [
    re('Ishni boshlash uchun telefoningizda joylashuvni \\(GPS\\) yoqing\\.?'),
    'Чтобы начать работу, включите геолокацию (GPS) на телефоне.',
    'To start the job, turn on location (GPS) on your phone.',
  ],
  [
    re('Belgilash uchun telefoningizda joylashuvni \\(GPS\\) yoqing\\.?'),
    'Чтобы отметить, включите геолокацию (GPS) на телефоне.',
    'To mark it, turn on location (GPS) on your phone.',
  ],
  [
    re("To'kilganini belgilash uchun telefoningizda joylashuvni \\(GPS\\) yoqing\\.?"),
    'Чтобы отметить выгрузку, включите геолокацию (GPS) на телефоне.',
    'To mark the unloading, turn on location (GPS) on your phone.',
  ],
  [
    re('Siz (.+) hududida emassiz \\(taxminan (.+) uzoqda\\)\\. Hududga yetib kelgach ishni boshlang\\.?'),
    'Вы не в махалле $1 (примерно $2 до неё). Начните работу, когда приедете.',
    'You are not in $1 (about $2 away). Start the job when you arrive.',
  ],
  [
    re('Siz (.+) hududida emassiz \\(taxminan (.+) uzoqda\\)\\. Hududga yetib kelgach belgilang\\.?'),
    'Вы не в махалле $1 (примерно $2 до неё). Отметьте, когда приедете.',
    'You are not in $1 (about $2 away). Mark it when you arrive.',
  ],
  [
    re("Mashinangiz siz bilan emas — GPS bo'yicha u taxminan (.+) uzoqda turibdi\\. Mashina bilan birga kelgach davom eting\\.?"),
    'Машина не рядом с вами. По GPS она стоит примерно в $1 от вас. Продолжите, когда приедете вместе с машиной.',
    'The truck is not with you. By GPS it is parked about $1 away. Continue when you arrive with the truck.',
  ],
  [
    re("Hali (\\d+) ta ko'cha yurilmagan\\. Yakunlash sababini tanlang\\.?"),
    'Осталось улиц: $1. Выберите, почему заканчиваете.',
    'Streets left: $1. Choose a reason for finishing.',
  ],
  [re("Ko'cha bu mahallaga tegishli emas\\.?"), 'Эта улица не из этой махалли', 'This street is not in this mahalla'],
  [
    re("Bu amal allaqachon bajarilgan yoki sessiya holati o'zgardi\\.?"),
    'Это уже сделано или работа изменилась',
    'This is already done or the job has changed',
  ],
  [
    re("Bu amalni hozir bajarib bo'lmaydi \\(holat: (.+)\\)\\.?"),
    'Сейчас это сделать нельзя (сейчас: $1)',
    'You cannot do this now (now: $1)',
  ],

  // ── Poligon ──
  [
    re("Chiqindi bu safar allaqachon to'kilgan deb belgilangan\\.?"),
    'В этот раз выгрузка уже отмечена',
    'Unloading is already marked for this trip',
  ],
  [re("Avval chiqindi to'kilganini belgilang\\.?"), 'Сначала отметьте, что мусор выгружен', 'First mark that the waste is unloaded'],
  [re('Poligon topilmadi\\.?'), 'Полигон не найден', 'Landfill not found'],
  [
    re('Siz chiqindixona hududida emassiz\\. Yetib borgach belgilang\\.?'),
    'Вы не на полигоне. Отметьте, когда приедете.',
    'You are not at the landfill. Mark it when you arrive.',
  ],
  [
    re('Siz (.+) hududida emassiz \\(taxminan (.+) uzoqda\\)\\. Yetib borgach belgilang\\.?'),
    'Вы не на полигоне: $1 (примерно $2 до него). Отметьте, когда приедете.',
    'You are not at the landfill: $1 (about $2 away). Mark it when you arrive.',
  ],
  [
    re('Siz (.+) hududida emassiz\\. Yetib borgach belgilang\\.?'),
    'Вы не на полигоне: $1. Отметьте, когда приедете.',
    'You are not at the landfill: $1. Mark it when you arrive.',
  ],

  // ── Ish kuni ──
  [re('Ish kuni topilmadi\\.?'), 'Рабочий день не найден', 'Working day not found'],
  [re('Bu ish kuni sizniki emas\\.?'), 'Это не ваш рабочий день', 'This working day is not yours'],
  [re('Ish kuni allaqachon yopilgan\\.?'), 'Рабочий день уже закрыт', 'The working day is already closed'],
  [
    re("Ish kunini boshlab bo'lmadi, qayta urinib ko'ring\\.?"),
    'Не удалось начать рабочий день, попробуйте ещё раз',
    'Could not start the working day, try again',
  ],
  [re('Bunday davlat raqamli mashina topilmadi\\.?'), 'Машина с таким госномером не найдена', 'No truck with this plate number'],
  [
    re('Bu mashinada boshqa haydovchi ish kunini boshlagan\\. Avval u tugatishi kerak\\.?'),
    'На этой машине рабочий день начал другой водитель. Сначала он должен закончить.',
    'Another driver started the working day on this truck. They must end it first.',
  ],
  [
    re('Bu mashinada (.+) ish kunini boshlagan\\. Avval u tugatishi kerak\\.?'),
    'На этой машине рабочий день начал другой водитель: $1. Сначала он должен закончить.',
    '$1 started the working day on this truck. They must end it first.',
  ],

  // ── Haydovchi, mashina, jadval ──
  [re('Haydovchi ruxsatlari yaroqsiz\\.?'), 'Доступ водителя недействителен', 'Driver access is not valid'],
  [re("Haydovchi bo'limiga ruxsat yo'q\\.?"), 'Нет доступа к разделу водителя', 'No access to the driver section'],
  [re('[Ff]oydalanuvchi aniqlanmadi\\.?'), 'Пользователь не определён. Войдите ещё раз', 'User not recognised. Sign in again'],
  [re("Sana YYYY-MM-DD shaklida bo'lishi kerak\\.?"), 'Неверный вид даты', 'Wrong date format'],
  [re('Sana yaroqsiz\\.?'), 'Неверная дата', 'Wrong date'],
  [re('Davlat raqami yaroqsiz\\.?'), 'Неверный госномер', 'Wrong plate number'],
  [re('Davlat raqami kerak\\.?'), 'Нужен госномер', 'Plate number is needed'],
  [
    re("Sizga mashina biriktirilmagan\\. Administrator bilan bog'laning\\.?"),
    'За вами не закреплена машина. Обратитесь к администратору.',
    'No truck is assigned to you. Contact the administrator.',
  ],
  [re('Bu mashina sizga biriktirilmagan\\.?'), 'Эта машина не закреплена за вами', 'This truck is not assigned to you'],
  [
    re('Faqat bugungi yoki kechagi xizmatni belgilash mumkin\\.?'),
    'Отметить можно только сегодня или вчера',
    'You can mark only today’s or yesterday’s service',
  ],
  [re('Mashina jadvali chegaradan oshdi\\.?'), 'График машины слишком большой', 'The truck’s schedule is too large'],
  [
    re('Davlat raqami bir nechta mashinaga mos keldi\\.?'),
    'Этот госномер подходит к нескольким машинам',
    'This plate number matches several trucks',
  ],
  [re('Mahalla aniqlanmadi\\.?'), 'Махалля не определена', 'Mahalla not recognised'],
  [re('Mashina jadvalidagi aniq xizmatni tanlang\\.?'), 'Выберите махаллю из графика машины', 'Choose a mahalla from the truck’s schedule'],
  [
    re("Kenglik va uzunlik birga, to'g'ri qiymatda berilishi kerak\\.?"),
    'Неверные данные о месте',
    'Wrong location data',
  ],
  [re('Kenglik va uzunlik birga berilishi kerak\\.?'), 'Неверные данные о месте', 'Wrong location data'],
  [re('Mashina topilmadi\\.?'), 'Машина не найдена', 'Truck not found'],
  [re('Bu kunda xizmat jadvalga kiritilmagan\\.?'), 'В этот день обслуживания нет в графике', 'No service is planned for this day'],

  // ── Muammo xabari va yozishma ──
  [re('Muammo xabari topilmadi\\.?'), 'Сообщение о проблеме не найдено', 'Problem report not found'],
  [
    re("Bu so'rov identifikatori boshqa xabar uchun ishlatilgan\\.?"),
    'Это сообщение уже отправлено. Напишите новое',
    'This message was already sent. Write a new one',
  ],
  [re("Xabar bo'sh bo'lmasin\\.?"), 'Напишите сообщение', 'Write a message'],
  [re('Xabar (\\d+) belgidan oshmasin\\.?'), 'Слишком длинное сообщение (не больше $1 знаков)', 'The message is too long (no more than $1 characters)'],
  [re('Identifikator yaroqsiz\\.?'), 'Запись не найдена', 'Record not found'],

  // ── Kirish va ariza ──
  [
    re("Arizangiz dispetcher tomonidan ko'rib chiqilmoqda\\.?"),
    'Диспетчер рассматривает вашу заявку',
    'The dispatcher is checking your application',
  ],
  [re('Arizangiz rad etilgan:?\\s*'), 'Ваша заявка отклонена', 'Your application was rejected'],
  [re('Arizangiz rad etilgan: ([\\s\\S]+)'), 'Ваша заявка отклонена: $1', 'Your application was rejected: $1'],
  [
    re('Username yoki telefon raqamidan faqat bittasini yuboring\\.?'),
    'Введите что-то одно: логин или номер телефона',
    'Enter only one: username or phone number',
  ],
  [re("Username yoki telefon raqami kiritilishi shart\\.?"), 'Введите логин или номер телефона', 'Enter a username or phone number'],
  [re("(?:Username|Foydalanuvchi nomi) yoki parol noto'g'ri\\.?"), 'Неверный логин или пароль', 'Wrong username or password'],
  [re("Telefon(?: raqami)? yoki parol noto'g'ri\\.?"), 'Неверный номер телефона или пароль', 'Wrong phone number or password'],
  [re("Refresh token noto'g'ri(?: yoki muddati o'tgan)?\\.?"), 'Вход устарел. Войдите ещё раз', 'Your sign-in has expired. Sign in again'],
  [
    re("Bu raqam ro'yxatdan o'tmagan\\. Avval ro'yxatdan o'ting\\.?"),
    'Этот номер не зарегистрирован. Сначала зарегистрируйтесь',
    'This number is not registered. Register first',
  ],
  [re('Bu telefon bilan hisob topilmadi\\.?'), 'Аккаунт с этим номером не найден', 'No account with this phone number'],
  [re('Hisob topilmadi\\.?'), 'Аккаунт не найден', 'Account not found'],
  [re('Foydalanuvchi topilmadi\\.?'), 'Пользователь не найден', 'User not found'],
  [re("Joriy parol noto'g'ri\\.?"), 'Неверный текущий пароль', 'Wrong current password'],
  [re("Parol noto'g'ri\\.?"), 'Неверный пароль', 'Wrong password'],
  [
    re("Juda ko'p noto'g'ri urinish\\. (\\d+) daqiqadan keyin qayta urinib ko'ring\\.?"),
    'Слишком много неверных попыток. Попробуйте снова через $1 мин',
    'Too many wrong attempts. Try again in $1 min',
  ],
  [
    re("Juda ko'p (?:urinish|so'rov)\\. Birozdan so'ng qayta urinib ko'ring\\.?"),
    'Слишком много попыток. Попробуйте немного позже',
    'Too many attempts. Try again a little later',
  ],
  [
    re("Xizmat vaqtincha ishlamayapti\\. Birozdan so'ng qayta urinib ko'ring\\.?"),
    'Сервис временно не работает. Попробуйте немного позже',
    'The service is not working right now. Try again a little later',
  ],
  [re("Ariza allaqachon ko'rib chiqilgan\\.?"), 'Заявка уже рассмотрена', 'The application was already reviewed'],
  [re('Ariza topilmadi\\.?'), 'Заявка не найдена', 'Application not found'],
  [re('Bu telefon raqami allaqachon mavjud\\.?'), 'Этот номер телефона уже занят', 'This phone number is already used'],
  [re('Bu username allaqachon mavjud\\.?'), 'Этот логин уже занят', 'This username is already used'],
  [
    re("Telefon \\+998X* formatida bo'lishi kerak\\.?"),
    'Введите номер телефона полностью: +998XXXXXXXXX',
    'Enter the full phone number: +998XXXXXXXXX',
  ],
  [
    re('Username 3-32 belgi: lotin harfi, raqam, nuqta, chiziqcha yoki pastki chiziq\\.?'),
    'Логин от 3 до 32 знаков: латинские буквы, цифры, точка, дефис или подчёркивание',
    'Username must be 3 to 32 characters: Latin letters, digits, dot, hyphen or underscore',
  ],
  [re("vehicleType: 'musorovoz' \\| 'multilift' \\| 'boshqa'"), 'Выберите вид машины', 'Choose the truck type'],

  // ── Hisobni o'chirish ──
  [
    re("Bu hisobni faqat administrator o'chira oladi\\.?"),
    'Этот аккаунт может удалить только администратор',
    'Only the administrator can delete this account',
  ],
  [
    re("Faqat fuqaro o'z hisobini o'chira oladi\\.?"),
    'Этот аккаунт так удалить нельзя',
    'This account cannot be deleted this way',
  ],

  // ── Umumiy xatolar (AllExceptionsFilter) ──
  [re("Ma'lumotlar noto'g'ri kiritilgan\\.?"), 'Данные введены неверно', 'The details are not correct'],
  [re("Avtorizatsiyadan o'tilmagan\\.?"), 'Войдите ещё раз', 'Sign in again'],
  [re("Ruxsat yo'q\\.?"), 'Нет доступа', 'No access'],
  [re('Topilmadi\\.?'), 'Не найдено', 'Not found'],
  [re('Serverda kutilmagan xatolik yuz berdi\\.?'), 'Ошибка на сервере. Попробуйте ещё раз', 'Server error. Try again'],
  [re("So'rov joriy holatga zid\\.?"), 'Сейчас это сделать нельзя', 'You cannot do this now'],
  [re('Xizmat vaqtincha ishlamayapti\\.?'), 'Сервис временно не работает', 'The service is not working right now'],
  [re("So'rov noto'g'ri\\.?"), 'Неверный запрос', 'Wrong request'],
  [re('Servis javob bermadi \\(vaqt tugadi\\)\\.?'), 'Сервер не ответил. Попробуйте ещё раз', 'The server did not answer. Try again'],
  [re('Servis hozircha mavjud emas\\.?'), 'Сервис временно не работает', 'The service is not working right now'],
  [re('Bunday manzil mavjud emas\\.?'), 'Не найдено', 'Not found'],
  [re('Mahalla topilmadi\\.?'), 'Махалля не найдена', 'Mahalla not found'],
  [re('Transport vositasi topilmadi\\.?'), 'Машина не найдена', 'Truck not found'],
];

/** Xabar ichida keladigan, o'zi ham o'giriladigan qiymatlar (sessiya holati). */
const TERMS: Record<string, [string, string]> = {
  'mahallada ishlamoqda': ['работа в махалле', 'working in the mahalla'],
  'poligonga ketmoqda': ['едет на полигон', 'going to the landfill'],
  poligonda: ['на полигоне', 'at the landfill'],
  'mahallaga qaytmoqda': ['едет обратно в махаллю', 'going back to the mahalla'],
};

/** Ushlangan qiymat: holat nomi va masofa birligi o'giriladi, nomlar o'zicha qoladi. */
function localizeValue(value: string, lang: 'ru' | 'en'): string {
  const term = TERMS[value];
  if (term) return lang === 'ru' ? term[0] : term[1];
  if (lang === 'en') return value;
  const dist = /^(\d+(?:\.\d+)?) (km|m)$/.exec(value);
  if (!dist) return value;
  return `${(dist[1] ?? '').replace('.', ',')} ${dist[2] === 'km' ? 'км' : 'м'}`;
}

/** Server matnini tanlangan tilga o'giradi; uz yoki noma'lum matn o'zgarmaydi. */
export function localizeServerText(text: string, lang: Lang): string {
  if (lang === 'uz') return text;
  const source = text.trim();
  for (const [pattern, ru, en] of RULES) {
    const match = pattern.exec(source);
    if (!match) continue;
    return (lang === 'ru' ? ru : en).replace(/\$(\d)/g, (_, i: string) => localizeValue(match[Number(i)] ?? '', lang));
  }
  return text;
}
