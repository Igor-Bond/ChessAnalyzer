/**
 * Позиция с фото — по клеткам (Р-38).
 *
 * Первый способ (Р-35) просил модель описать всю доску рядами. На живой
 * доске, снятой под углом, это провалилось: 28 ошибок на 25 фигур. Фигуры
 * модель различает, а держать сетку 8×8 на перспективе — нет. Не держит она
 * и геометрию: углы называет с ошибкой до клетки, а на снимке сбоку
 * путает, какой угол a1. Поэтому геометрия — на коде:
 *
 * 1. Модель показывает углы игрового поля приблизительно и переписывает
 *    подписи по краям доски как текст («hgfedcba» внизу) — читать текст ей
 *    проще, чем называть угол.
 * 2. Код подгоняет сетку к шахматному узору снимка: светлые клетки там, где
 *    светло, тёмные — где темно. Сдвиг даже на полклетки узор ломает,
 *    поэтому совпадение находится точно.
 * 3. Поворот: a1 всегда тёмное поле — цвет угла отсекает ошибку на 90°;
 *    белые снизу или сверху — по подписям. Без подписей снимки сводятся
 *    между собой по тому, где на них что-то стоит, а всю доску
 *    разворачивают пешки.
 * 4. Каждая клетка вырезается из исходного снимка вместе с местом над ней
 *    (фигура высокая и на снимке торчит вверх), основание обведено. Снимков
 *    несколько — вырезы одной клетки стоят рядом: фигуру, закрытую спереди
 *    на одном снимке, видно на другом. Модели остаётся узнать фигуру.
 */

const ВЕРТИКАЛИ = 'abcdefgh';

/** Угловые поля по кругу — так они идут на снимке против часовой стрелки. */
const КРУГ = ['a1', 'h1', 'h8', 'a8'];
const УГЛОВАЯ = { a1: [0, 0], h1: [7, 0], h8: [7, 7], a8: [0, 7] };

/** Углы в порядке снимка: левый верхний, правый верхний, правый нижний, левый нижний. */
const ПОЛОЖЕНИЯ = ['top_left', 'top_right', 'bottom_right', 'bottom_left'];
const ЕДИНИЧНЫЙ = [[0, 0], [1, 0], [1, 1], [0, 1]];

/** Слабее этого (разница яркости светлых и тёмных клеток) узор не найден. */
const СЛАБЫЙ_УЗОР = 12;

// ================== ВОПРОСЫ ==================

const ТОЧКА = { type: 'ARRAY', items: { type: 'INTEGER' } };

export const СХЕМА_УГЛОВ = {
    type: 'OBJECT',
    properties: {
        images: {
            type: 'ARRAY',
            items: {
                type: 'OBJECT',
                properties: {
                    image: { type: 'INTEGER' },
                    found: { type: 'BOOLEAN' },
                    top_left: ТОЧКА,
                    top_right: ТОЧКА,
                    bottom_right: ТОЧКА,
                    bottom_left: ТОЧКА,
                    bottom: { type: 'STRING' },
                    top: { type: 'STRING' },
                    left: { type: 'STRING' },
                    right: { type: 'STRING' }
                },
                // Всё обязательно: необязательное модель пропускает — живьём
                // отдала три угла без подписей. Нет подписи — пустая строка.
                required: ['image', 'found', ...ПОЛОЖЕНИЯ, 'bottom', 'top', 'left', 'right'],
                propertyOrdering: ['image', 'found', ...ПОЛОЖЕНИЯ, 'bottom', 'top', 'left', 'right']
            }
        }
    },
    required: ['images']
};

export function вопросУглов(снимков = 1) {
    return `${снимков > 1 ? `The ${снимков} images show the same chessboard from different angles.` : 'The image shows a chessboard.'}
For each image find the playing area — the 8×8 squares only, without the wooden frame and the margin.
Give its four outer corners as they appear in the image: "top_left", "top_right", "bottom_right", "bottom_left", each as [y, x] normalized to 0–1000 of that image.
Then copy the coordinates printed in the margin around the board, if there are any, exactly as printed, in this order:
"bottom" — along the bottom side of the image, left to right; "top" — along the top side, left to right;
"left" — along the left side, top to bottom; "right" — along the right side, top to bottom.
For example "abcdefgh", "hgfedcba", "12345678" or "87654321". The labels may be upside down or sideways — still write the letter or digit. Leave a side empty if nothing is printed there.
Answer for every image: "image" (1-based), "found" (false if there is no chessboard), the corners and the labels.`;
}

export const СХЕМА_КЛЕТОК = {
    type: 'OBJECT',
    properties: {
        squares: {
            type: 'ARRAY',
            items: {
                type: 'OBJECT',
                properties: {
                    sq: { type: 'STRING' },
                    piece: { type: 'STRING' },
                    unsure: { type: 'BOOLEAN' }
                },
                required: ['sq', 'piece']
            }
        }
    },
    required: ['squares']
};

export function вопросКлеток(листов = 1, видов = 1) {
    const много = видов > 1;
    return `${листов > 1 ? `The ${листов} images are sheets` : 'The image is a sheet'} of cells cut from ${много ? `${видов} photos of the same chessboard taken from different sides` : 'a photo of a chessboard'}. Each cell is one square of the board; its name is written under the cell.${много ? ` A cell holds ${видов} pictures side by side — the same square in each photo.` : ''}
In ${много ? 'every picture' : 'the picture'} the square is outlined in red — a slanted quadrilateral, because the photo is taken at an angle — and the space above it is shown, where a piece standing on that square rises.
For every cell tell what stands ON that square — its foot must be inside the red outline: K Q R B N P for white pieces, k q r b n p for black pieces, "." if the square is empty.
Parts of neighbouring pieces are often visible and do not count: a piece standing behind rises above the outline; a piece standing in front can cover the outline from below, and its foot is then below the outline.${много ? ' If in one picture the square is hidden or unclear, trust the picture where it is seen clearly.' : ''}
White pieces are the light ones, black pieces the dark ones. King — the tallest, a cross on top; queen — tall, with a crown; bishop — a pointed head with a slit; rook — a tower with a flat battlement top; knight — a horse head; pawn — the smallest, a ball on top.
Answer for all 64 squares: "sq" (the name under the cell), "piece", and "unsure": true if you are not sure.`;
}

// ================== ГЕОМЕТРИЯ ==================

/**
 * Перспективное преобразование по четырём парам точек: из (u, v) в (x, y).
 *
 * @returns {number[]} 8 чисел h11…h32 (h33 = 1)
 */
export function гомография(из, в) {
    const А = [];
    const б = [];
    for (let i = 0; i < 4; i++) {
        const [u, v] = из[i];
        const [x, y] = в[i];
        А.push([u, v, 1, 0, 0, 0, -u * x, -v * x]);
        б.push(x);
        А.push([0, 0, 0, u, v, 1, -u * y, -v * y]);
        б.push(y);
    }
    return решить(А, б);
}

/** Гаусс с выбором главного элемента. */
function решить(А, б) {
    const n = б.length;
    const м = А.map((ряд, i) => [...ряд, б[i]]);

    for (let к = 0; к < n; к++) {
        let гл = к;
        for (let i = к + 1; i < n; i++) if (Math.abs(м[i][к]) > Math.abs(м[гл][к])) гл = i;
        if (Math.abs(м[гл][к]) < 1e-12) throw new Error('Углы доски вырождены');
        [м[к], м[гл]] = [м[гл], м[к]];

        for (let i = к + 1; i < n; i++) {
            const д = м[i][к] / м[к][к];
            for (let j = к; j <= n; j++) м[i][j] -= д * м[к][j];
        }
    }

    const х = new Array(n).fill(0);
    for (let i = n - 1; i >= 0; i--) {
        let с = м[i][n];
        for (let j = i + 1; j < n; j++) с -= м[i][j] * х[j];
        х[i] = с / м[i][i];
    }
    return х;
}

export function применить(h, u, v) {
    const з = h[6] * u + h[7] * v + 1;
    return [(h[0] * u + h[1] * v + h[2]) / з, (h[3] * u + h[4] * v + h[5]) / з];
}

/** Четыре точки — по кругу от левой верхней, по часовой стрелке на снимке. */
export function поКругу(точки) {
    const цx = точки.reduce((с, т) => с + т[0], 0) / 4;
    const цy = точки.reduce((с, т) => с + т[1], 0) / 4;
    const по = [...точки].sort((а, б) => Math.atan2(а[1] - цy, а[0] - цx) - Math.atan2(б[1] - цy, б[0] - цx));
    // atan2 на снимке (y вниз) идёт по часовой; первой — ближайшую к левому верхнему углу
    const старт = по.reduce((лучший, т, i) => (т[0] + т[1] < по[лучший][0] + по[лучший][1] ? i : лучший), 0);
    return [...по.slice(старт), ...по.slice(0, старт)];
}

/**
 * Имена полей в клетках сетки снимка (ряд 0 — верх, столбец 0 — лево).
 *
 * @param {number} k — поворот: в левом нижнем углу снимка — поле КРУГ[k]
 *   (0 — белые снизу, 1 — белые слева, 2 — чёрные снизу, 3 — белые справа)
 */
export function имена(k) {
    const угол = (i) => УГЛОВАЯ[КРУГ[(k + i) % 4]];
    const [лн, пн, пв, лв] = [угол(0), угол(1), угол(2), угол(3)];
    const клетки = [];
    for (let ряд = 0; ряд < 8; ряд++) {
        клетки.push([]);
        for (let столбец = 0; столбец < 8; столбец++) {
            const u = столбец / 7;
            const v = ряд / 7;
            const т = [0, 1].map((к) => Math.round((1 - u) * (1 - v) * лв[к] + u * (1 - v) * пв[к] + u * v * пн[к] + (1 - u) * v * лн[к]));
            клетки[ряд].push(`${ВЕРТИКАЛИ[т[0]]}${т[1] + 1}`);
        }
    }
    return клетки;
}

/** Где поле на сетке снимка при повороте k: имя → [ряд, столбец]. */
function места(k) {
    const м = {};
    имена(k).forEach((ряд, r) => ряд.forEach((поле, c) => {
        м[поле] = [r, c];
    }));
    return м;
}

// ================== СЕТКА ПО УЗОРУ ==================

/** Снимок — в яркость, для подгонки сетки. */
export function серый({ width, height, data }) {
    const я = new Float32Array(width * height);
    for (let i = 0; i < я.length; i++) я[i] = 0.299 * data[i * 4] + 0.587 * data[i * 4 + 1] + 0.114 * data[i * 4 + 2];
    return { w: width, h: height, я };
}

const ДОЛИ = [0.2, 0.4, 0.6, 0.8];
const ГРУБО = [0.25, 0.5, 0.75];
// Точки у самых краёв клетки: по серединам сдвиг меньше пятой части клетки не виден
const ТОНКО = [0.05, 0.2, 0.35, 0.5, 0.65, 0.8, 0.95];

/** Средняя яркость середины каждой клетки сетки (NaN — клетка за краем снимка). */
function яркостиКлеток(с, точки, доли = ДОЛИ) {
    const h = гомография(ЕДИНИЧНЫЙ, точки);
    const итог = new Float32Array(64);
    for (let ряд = 0; ряд < 8; ряд++) {
        for (let столбец = 0; столбец < 8; столбец++) {
            let сумма = 0;
            let n = 0;
            for (const а of доли) {
                for (const б of доли) {
                    const [x, y] = применить(h, (столбец + а) / 8, (ряд + б) / 8);
                    const xi = Math.round(x);
                    const yi = Math.round(y);
                    if (xi < 0 || yi < 0 || xi >= с.w || yi >= с.h) continue;
                    сумма += с.я[yi * с.w + xi];
                    n++;
                }
            }
            итог[ряд * 8 + столбец] = n * 2 < доли.length * доли.length ? NaN : сумма / n;
        }
    }
    return итог;
}

/** Светлая ли клетка сетки, если левая верхняя светлая (или нет). */
const светлая = (ряд, столбец, светлыйЛВ) => ((ряд + столбец) % 2 === 0) === светлыйЛВ;

/**
 * Насколько сетка ложится на шахматный узор: средняя яркость клеток, что
 * должны быть светлыми, минус тёмных. Сдвиг на клетку меняет знак.
 *
 * @param {boolean} светлыйЛВ — левая верхняя клетка сетки светлая
 */
export function совпадениеСУзором(с, точки, светлыйЛВ, доли = ДОЛИ) {
    const я = яркостиКлеток(с, точки, доли);
    let свет = 0;
    let нс = 0;
    let тень = 0;
    let нт = 0;
    for (let i = 0; i < 64; i++) {
        if (Number.isNaN(я[i])) continue;
        if (светлая(Math.floor(i / 8), i % 8, светлыйЛВ)) {
            свет += я[i];
            нс++;
        } else {
            тень += я[i];
            нт++;
        }
    }
    return нс >= 16 && нт >= 16 ? свет / нс - тень / нт : -Infinity;
}

/** Что двигать при уточнении: углы, рёбра, всю сетку. */
const ГРУППЫ = [[0], [1], [2], [3], [0, 1], [1, 2], [2, 3], [3, 0], [0, 1, 2, 3]];
const РАСТЯЖЕНИЯ = [0.85, 0.92, 1, 1.08, 1.16];

/**
 * Подогнать углы к узору (Р-38): модель ошибается до клетки, узор — нет.
 *
 * Сначала грубо: вся сетка целиком, сдвиги до полутора клеток и
 * растяжения, обе гипотезы цвета левой верхней клетки. Узор периодичен —
 * сетка, сползшая на две клетки, тоже совпадает, только хуже (часть её на
 * рамке), — поэтому уточняются несколько лучших и непохожих начал, а не одно.
 *
 * @param {Array<[x, y]>} точки — в пикселях, поКругу
 * @returns {{ точки, светлыйЛВ, совпадение }}
 */
export function подогнатьУглы(с, точки) {
    const длина = (а, б) => Math.hypot(а[0] - б[0], а[1] - б[1]);
    const клетка = (длина(точки[0], точки[1]) + длина(точки[1], точки[2]) + длина(точки[2], точки[3]) + длина(точки[3], точки[0])) / 32;
    const цx = точки.reduce((s, т) => s + т[0], 0) / 4;
    const цy = точки.reduce((s, т) => s + т[1], 0) / 4;

    const кандидаты = [];
    for (const светлыйЛВ of [true, false]) {
        for (const sx of РАСТЯЖЕНИЯ) {
            for (const sy of РАСТЯЖЕНИЯ) {
                for (let i = -6; i <= 6; i++) {
                    for (let j = -6; j <= 6; j++) {
                        const т = точки.map(([x, y]) => [цx + (x - цx) * sx + i * 0.25 * клетка, цy + (y - цy) * sy + j * 0.25 * клетка]);
                        кандидаты.push({ т, светлыйЛВ, о: совпадениеСУзором(с, т, светлыйЛВ, ГРУБО) });
                    }
                }
            }
        }
    }
    кандидаты.sort((а, б) => б.о - а.о);

    const старты = [];
    for (const к of кандидаты) {
        if (старты.length >= 4) break;
        const рядом = старты.some((с2) => с2.светлыйЛВ === к.светлыйЛВ && к.т.every((т, у) => длина(т, с2.т[у]) < 0.5 * клетка));
        if (!рядом) старты.push(к);
    }

    let лучший = null;
    for (const старт of старты) {
        const итог = уточнитьУглы(с, старт.т, старт.светлыйЛВ, клетка);
        if (!лучший || итог.совпадение > лучший.совпадение) лучший = итог;
    }
    return лучший;
}

/**
 * Сетку, что легла почти верно, — точно: сдвигаем углы, рёбра и всю сетку
 * на сетку шагов, оставляя лучший, и мельчим шаг. По одному углу мало:
 * промах на ряд так только перекашивает сетку.
 */
function уточнитьУглы(с, точки, светлыйЛВ, клетка) {
    const т = точки.map((p) => [...p]);

    for (const [доля, доли] of [[0.25, ДОЛИ], [0.12, ДОЛИ], [0.06, ТОНКО], [0.03, ТОНКО], [0.015, ТОНКО]]) {
        const шаг = Math.max(0.5, доля * клетка);
        let о = совпадениеСУзором(с, т, светлыйЛВ, доли);
        for (let проход = 0; проход < 2; проход++) {
            for (const группа of ГРУППЫ) {
                const было = группа.map((у) => т[у]);
                let лучше = было;
                for (let dx = -2; dx <= 2; dx++) {
                    for (let dy = -2; dy <= 2; dy++) {
                        if (!dx && !dy) continue;
                        группа.forEach((у, j) => {
                            т[у] = [было[j][0] + dx * шаг, было[j][1] + dy * шаг];
                        });
                        const н = совпадениеСУзором(с, т, светлыйЛВ, доли);
                        if (н > о) {
                            о = н;
                            лучше = группа.map((у) => т[у]);
                        }
                    }
                }
                группа.forEach((у, j) => {
                    т[у] = лучше[j];
                });
            }
        }
    }
    // Мерило для сравнения начал и порога — одно, по серединам клеток
    return { точки: т, светлыйЛВ, совпадение: совпадениеСУзором(с, т, светлыйЛВ) };
}

/**
 * Где на снимке что-то стоит: насколько середина клетки отличается по
 * яркости от пустых клеток её цвета. Грубо — фигура сзади заходит на
 * соседнюю клетку, — но чтобы свести снимки без подписей, хватает.
 */
export function занятость(с, точки, светлыйЛВ) {
    const я = яркостиКлеток(с, точки);
    const медиана = (м) => {
        const с2 = м.filter((x) => !Number.isNaN(x)).sort((а, б) => а - б);
        return с2.length ? с2[Math.floor(с2.length / 2)] : 0;
    };
    const свет = [];
    const тень = [];
    for (let i = 0; i < 64; i++) (светлая(Math.floor(i / 8), i % 8, светлыйЛВ) ? свет : тень).push(я[i]);
    const мс = медиана(свет);
    const мт = медиана(тень);
    const размах = Math.max(1, мс - мт);
    return Array.from(я, (x, i) => (Number.isNaN(x) ? 0 : Math.abs(x - (светлая(Math.floor(i / 8), i % 8, светлыйЛВ) ? мс : мт)) / размах));
}

// ================== ПОВОРОТ ==================

/** Подпись края — «буквы+», «цифры-» и т. п. (возрастают слева направо / сверху вниз), или null. */
export function прочестьКрай(текст) {
    const знаки = String(текст ?? '').toLowerCase().match(/[a-h1-8]/g) || [];
    const буквы = знаки.filter((з) => з >= 'a').map((з) => з.charCodeAt(0));
    const цифры = знаки.filter((з) => з < 'a').map(Number);
    const [вид, ряд] = буквы.length >= цифры.length ? ['буквы', буквы] : ['цифры', цифры];
    if (ряд.length < 2) return null;

    let вверх = 0;
    let вниз = 0;
    for (let i = 1; i < ряд.length; i++) {
        if (ряд[i] > ряд[i - 1]) вверх++;
        else if (ряд[i] < ряд[i - 1]) вниз++;
    }
    if (вверх === вниз) return null;
    return `${вид}${вверх > вниз ? '+' : '-'}`;
}

/** Какой поворот k даёт такую подпись на краю. */
const ПОВОРОТ_ПО_КРАЮ = {
    bottom: { 'буквы+': 0, 'цифры+': 1, 'буквы-': 2, 'цифры-': 3 },
    top: { 'буквы+': 0, 'цифры+': 1, 'буквы-': 2, 'цифры-': 3 },
    left: { 'цифры-': 0, 'буквы+': 1, 'цифры+': 2, 'буквы-': 3 },
    right: { 'цифры-': 0, 'буквы+': 1, 'цифры+': 2, 'буквы-': 3 }
};

/**
 * Поворот снимка по цвету угла и подписям.
 *
 * a1 и h8 — тёмные: если левая нижняя клетка тёмная, в ней a1 или h8
 * (k = 0 или 2), иначе h1 или a8 (k = 1 или 3). Из двух выбирают подписи;
 * нижний край весит больше — его буквы стоят прямо.
 *
 * @returns {{ k, уверенно }}
 */
export function поворот(края, тёмныйЛН) {
    const голоса = [0, 0, 0, 0];
    for (const [край, вес] of [['bottom', 2], ['top', 1], ['left', 1], ['right', 1]]) {
        const п = прочестьКрай(края?.[край]);
        if (п) голоса[ПОВОРОТ_ПО_КРАЮ[край][п]] += вес;
    }
    const [а, б] = тёмныйЛН ? [0, 2] : [1, 3];
    if (голоса[а] === голоса[б]) return { k: а, уверенно: false };
    return { k: голоса[а] > голоса[б] ? а : б, уверенно: true };
}

/** Занятость снимка — по полям доски при повороте k. */
function поПолям(вид, k) {
    const п = {};
    имена(k).forEach((ряд, r) => ряд.forEach((поле, c) => {
        п[поле] = вид.занятость[r * 8 + c];
    }));
    return п;
}

function связь(а, б) {
    const поля = Object.keys(а);
    const ма = поля.reduce((s, п) => s + а[п], 0) / поля.length;
    const мб = поля.reduce((s, п) => s + б[п], 0) / поля.length;
    let ч = 0;
    let за = 0;
    let зб = 0;
    for (const п of поля) {
        ч += (а[п] - ма) * (б[п] - мб);
        за += (а[п] - ма) ** 2;
        зб += (б[п] - мб) ** 2;
    }
    return за && зб ? ч / Math.sqrt(за * зб) : 0;
}

/**
 * Снимки без уверенного поворота — к остальным: из двух поворотов (k и
 * k + 2, цвет угла у них один) берётся тот, при котором занятые клетки
 * совпадают с занятыми на опорном снимке — первом уверенном или первом.
 *
 * @returns {boolean} поворот доски известен (по подписям хотя бы одного снимка)
 */
export function согласовать(виды) {
    const опорный = виды.find((в) => в.уверенно) ?? виды[0];
    const образец = поПолям(опорный, опорный.k);
    for (const в of виды) {
        if (в === опорный || в.уверенно) continue;
        const другой = (в.k + 2) % 4;
        if (связь(поПолям(в, другой), образец) > связь(поПолям(в, в.k), образец)) в.k = другой;
    }
    return виды.some((в) => в.уверенно);
}

/**
 * Насколько расстановка похожа на правду: пешки обычно у своего края, на
 * крайних горизонталях их не бывает.
 */
export function правдоподобие(расстановка) {
    let с = 0;
    for (const [поле, ф] of Object.entries(расстановка)) {
        if (ф[1] !== 'P') continue;
        const г = Number(поле[1]);
        if (г === 1 || г === 8) с -= 5;
        с += ф[0] === 'w' ? 4.5 - г : г - 4.5;
    }
    return с;
}

/** Доска на 180°: a1 ↔ h8. */
export function развернуть(расстановка) {
    const итог = {};
    for (const [поле, ф] of Object.entries(расстановка)) {
        итог[`${ВЕРТИКАЛИ[7 - ВЕРТИКАЛИ.indexOf(поле[0])]}${9 - Number(поле[1])}`] = ф;
    }
    return итог;
}

// ================== ОТВЕТЫ ==================

/**
 * Ответ об углах — по снимкам: { точки (доли снимка, поКругу), края } или null.
 *
 * Угла может не хватать: живьём gemini-3.6-flash отдала три угла из
 * четырёх. Четвёртый достраивается до параллелограмма — грубо, но сетку
 * дальше всё равно подгоняет узор.
 */
export function разобратьУглы(ответ, снимков) {
    const итог = new Array(снимков).fill(null);
    for (const о of Array.isArray(ответ?.images) ? ответ.images : []) {
        const i = Number(о?.image) - 1;
        if (!(i >= 0 && i < снимков) || о.found === false) continue;

        const точки = ПОЛОЖЕНИЯ.map((п) => {
            const т = о[п];
            return Array.isArray(т) && т.length === 2 && т.every((ч) => Number.isFinite(Number(ч))) ? [Number(т[1]) / 1000, Number(т[0]) / 1000] : null;
        });
        const нет = точки.filter((т) => !т).length;
        if (нет > 1) continue;
        if (нет === 1) {
            const у = точки.indexOf(null);
            const [а, б, против] = [точки[(у + 1) % 4], точки[(у + 3) % 4], точки[(у + 2) % 4]];
            точки[у] = [а[0] + б[0] - против[0], а[1] + б[1] - против[1]];
        }

        итог[i] = {
            точки: поКругу(точки),
            края: { bottom: о.bottom, top: о.top, left: о.left, right: о.right }
        };
    }
    return итог;
}

const КОДЫ = { k: 'K', q: 'Q', r: 'R', b: 'B', n: 'N', p: 'P' };

function код(знак) {
    const з = String(знак ?? '').trim();
    if (!з || з === '.' || з === '-') return '';
    const ф = КОДЫ[з[0].toLowerCase()];
    if (!ф) return null;
    return (з[0] === з[0].toUpperCase() ? 'w' : 'b') + ф;
}

/**
 * Ответ по клеткам — в расстановку.
 *
 * Сомнительны: клетки, о которых модель не уверена или не ответила, и
 * невозможное — не один король цвета, пешка на крайней горизонтали.
 * Поворот доски неизвестен (подписей нет ни на одном снимке) — доску
 * разворачивают пешки.
 *
 * @returns {{ расстановка, сомнительные: string[], развёрнуто }}
 */
export function итогКлеток(ответ, поворотИзвестен = true) {
    let расстановка = {};
    const ответили = new Set();
    let сомнительные = new Set();

    for (const о of Array.isArray(ответ?.squares) ? ответ.squares : []) {
        const поле = String(о?.sq ?? '').trim().toLowerCase();
        if (!/^[a-h][1-8]$/.test(поле) || ответили.has(поле)) continue;
        ответили.add(поле);
        const к = код(о.piece);
        if (к) расстановка[поле] = к;
        if (к === null || о.unsure) сомнительные.add(поле);
    }
    for (const в of ВЕРТИКАЛИ) for (let г = 1; г <= 8; г++) if (!ответили.has(`${в}${г}`)) сомнительные.add(`${в}${г}`);

    const развёрнуто = !поворотИзвестен && правдоподобие(развернуть(расстановка)) > правдоподобие(расстановка);
    if (развёрнуто) {
        расстановка = развернуть(расстановка);
        сомнительные = new Set(Object.keys(развернуть(Object.fromEntries([...сомнительные].map((п) => [п, 1])))));
    }

    for (const цвет of ['w', 'b']) {
        const короли = Object.keys(расстановка).filter((п) => расстановка[п] === `${цвет}K`);
        if (короли.length > 1) короли.forEach((п) => сомнительные.add(п));
    }
    for (const [поле, ф] of Object.entries(расстановка)) if (ф[1] === 'P' && /[18]$/.test(поле)) сомнительные.add(поле);

    return { расстановка, сомнительные: [...сомнительные], развёрнуто };
}

// ================== ХОЛСТЫ ==================

async function открыть(адрес) {
    return new Promise((готово, отказ) => {
        const к = new Image();
        к.onload = () => готово(к);
        к.onerror = () => отказ(new Error('Снимок не открылся'));
        к.src = адрес;
    });
}

/**
 * Снимок — к чтению по клеткам: подогнать сетку к узору, понять поворот,
 * прикинуть занятость клеток.
 *
 * @param {{ адрес }} снимок
 * @param {{ точки, края }} найдено — из разобратьУглы
 * @returns {Promise<null | { картинка, точки, k, уверенно, совпадение, занятость }>}
 *   null — узора на месте доски не нашлось
 */
export async function подготовитьСнимок(снимок, найдено) {
    const картинка = await открыть(снимок.адрес);
    const W = картинка.naturalWidth;
    const H = картинка.naturalHeight;
    const холст = document.createElement('canvas');
    холст.width = W;
    холст.height = H;
    const кх = холст.getContext('2d', { willReadFrequently: true });
    кх.drawImage(картинка, 0, 0);

    const с = серый(кх.getImageData(0, 0, W, H));
    const сетка = подогнатьУглы(с, найдено.точки.map(([x, y]) => [x * W, y * H]));
    if (!(сетка.совпадение >= СЛАБЫЙ_УЗОР)) return null;

    // Левая нижняя клетка (ряд 7, столбец 0) другого цвета, чем левая верхняя
    const { k, уверенно } = поворот(найдено.края, сетка.светлыйЛВ);
    return {
        картинка,
        точки: сетка.точки,
        k,
        уверенно,
        совпадение: сетка.совпадение,
        занятость: занятость(с, сетка.точки, сетка.светлыйЛВ)
    };
}

/** Вырез: ширина, место под снимок; клетка: подпись снизу, зазоры. */
export const ПЛИТКА = { ш: 112, в: 224, подпись: 22, между: 3, зазор: 10 };

/**
 * Клетка снимка — на вырез: из исходного снимка с местом над клеткой под
 * самую высокую фигуру, без растяжки; основание обведено.
 *
 * Высота фигуры на снимке зависит от наклона: сверху клетка выглядит
 * квадратом, а фигура — кружком; сбоку клетка сплющена, а фигура видна во
 * весь рост. Отсюда множитель √(1 − (высота/ширина клетки)²).
 */
function вырез(к, вид, ряд, столбец, x, y) {
    const h = вид.h ?? (вид.h = гомография(ЕДИНИЧНЫЙ, вид.точки));
    const четыре = [[столбец, ряд], [столбец + 1, ряд], [столбец + 1, ряд + 1], [столбец, ряд + 1]]
        .map(([u, v]) => применить(h, u / 8, v / 8));
    const xs = четыре.map((т) => т[0]);
    const ys = четыре.map((т) => т[1]);
    const ш = Math.max(...xs) - Math.min(...xs);
    const в = Math.max(...ys) - Math.min(...ys);
    const подъём = 1.9 * ш * Math.sqrt(Math.max(0.15, 1 - (в / ш) ** 2));

    const bx = Math.min(...xs) - 0.12 * ш;
    const by = Math.min(...ys) - подъём;
    const bw = ш * 1.24;
    const bh = в + подъём + 0.2 * в;
    const м = Math.min(ПЛИТКА.ш / bw, ПЛИТКА.в / bh);
    const ox = x + (ПЛИТКА.ш - bw * м) / 2;
    const oy = y + ПЛИТКА.в - bh * м;

    к.drawImage(вид.картинка, bx, by, bw, bh, ox, oy, bw * м, bh * м);

    к.strokeStyle = '#ff1a1a';
    к.lineWidth = 2;
    к.beginPath();
    четыре.forEach(([px, py], i) => {
        const тx = ox + (px - bx) * м;
        const тy = oy + (py - by) * м;
        if (i) к.lineTo(тx, тy);
        else к.moveTo(тx, тy);
    });
    к.closePath();
    к.stroke();
}

/**
 * Листы клеток для модели: поля по порядку диаграммы (8-я горизонталь
 * сверху), у каждого — вырезы со всех снимков рядом и имя под ними.
 * В листе — четыре ряда и около 32 вырезов: мельче модель видит хуже.
 *
 * @param {Array} виды — из подготовитьСнимок, с поворотом после согласовать
 * @returns {Array<{ mime, data, адрес }>}
 */
export function нарисоватьЛисты(виды) {
    const V = виды.length;
    const вРяд = Math.max(1, Math.floor(8 / V));
    const наЛист = 4 * вРяд;
    const ширинаКлетки = V * ПЛИТКА.ш + (V - 1) * ПЛИТКА.между;
    const высотаКлетки = ПЛИТКА.в + ПЛИТКА.подпись;
    const поМестам = виды.map((в) => места(в.k));

    const поля = [];
    for (let г = 8; г >= 1; г--) for (const в of ВЕРТИКАЛИ) поля.push(`${в}${г}`);

    const листы = [];
    for (let начало = 0; начало < 64; начало += наЛист) {
        const часть = поля.slice(начало, начало + наЛист);
        const лист = document.createElement('canvas');
        лист.width = вРяд * (ширинаКлетки + ПЛИТКА.зазор) + ПЛИТКА.зазор;
        лист.height = Math.ceil(часть.length / вРяд) * (высотаКлетки + ПЛИТКА.зазор) + ПЛИТКА.зазор;
        const к = лист.getContext('2d');
        к.fillStyle = '#fff';
        к.fillRect(0, 0, лист.width, лист.height);

        часть.forEach((поле, i) => {
            const x = ПЛИТКА.зазор + (i % вРяд) * (ширинаКлетки + ПЛИТКА.зазор);
            const y = ПЛИТКА.зазор + Math.floor(i / вРяд) * (высотаКлетки + ПЛИТКА.зазор);
            виды.forEach((вид, v) => {
                const [ряд, столбец] = поМестам[v][поле];
                вырез(к, вид, ряд, столбец, x + v * (ПЛИТКА.ш + ПЛИТКА.между), y);
            });
            if (V > 1) {
                к.strokeStyle = '#888';
                к.lineWidth = 1;
                к.strokeRect(x - 3.5, y - 3.5, ширинаКлетки + 7, высотаКлетки + 5);
            }
            к.fillStyle = '#000';
            к.font = 'bold 17px sans-serif';
            к.textAlign = 'center';
            к.fillText(поле, x + ширинаКлетки / 2, y + ПЛИТКА.в + 17);
        });

        const адрес = лист.toDataURL('image/jpeg', 0.9);
        листы.push({ mime: 'image/jpeg', data: адрес.slice(адрес.indexOf(',') + 1), адрес });
    }
    return листы;
}
