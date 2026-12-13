/**
 * Позиция с фото — по клеткам (Р-38).
 *
 * Первый способ (Р-35) просил модель описать всю доску рядами. На живой
 * доске, снятой под углом, это провалилось: 28 ошибок на 25 фигур. Фигуры
 * модель различает, а держать сетку 8×8 на перспективе — нет. Поэтому так,
 * как делают специализированные системы:
 *
 * 1. Модель показывает четыре угла игрового поля и говорит, какой из них
 *    a1 (по напечатанным буквам и цифрам) — короткий ответ.
 * 2. Код выпрямляет доску перспективным преобразованием и режет её на 64
 *    клетки, к каждой — место над ней (фигуры высокие и на снимке торчат
 *    вверх), и подписывает каждую клетку её именем.
 * 3. Модель отвечает по подписанным клеткам: что стоит на обведённом
 *    основании. Сетку держать не надо, ориентацию путать негде.
 *
 * Снимков может быть несколько: у каждой клетки — ответы со всех, и где
 * они расходятся, клетка отмечается неуверенной.
 *
 * Здесь — геометрия и разбор, без сети; холсты — в нарисоватьЛисты.
 */

const ВЕРТИКАЛИ = 'abcdefgh';

/** Углы игрового поля — в координатах доски (вертикаль, горизонталь), от угла a1. */
const УГЛЫ = { a1: [0, 0], h1: [8, 0], h8: [8, 8], a8: [0, 8] };

/** Клетка — столько точек на выпрямленной доске. */
export const КЛЕТКА = 96;

/** Над клеткой — столько клеток места: фигура на снимке торчит вверх. */
export const НАД = 1.3;

// ================== ВОПРОСЫ ==================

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
                    a1: { type: 'ARRAY', items: { type: 'INTEGER' } },
                    h1: { type: 'ARRAY', items: { type: 'INTEGER' } },
                    h8: { type: 'ARRAY', items: { type: 'INTEGER' } },
                    a8: { type: 'ARRAY', items: { type: 'INTEGER' } }
                },
                required: ['image', 'found']
            }
        }
    },
    required: ['images']
};

export function вопросУглов(снимков = 1) {
    return `${снимков > 1 ? `The ${снимков} images show the same chessboard from different angles.` : 'The image shows a chessboard.'}
For each image find the playing area — the 8×8 squares only, without the wooden frame or the margin with letters and numbers.
Give its four outer corners as [y, x], normalized to 0–1000 of that image: "a1" is the corner of the playing area at square a1, "h1" at square h1, "h8" at square h8, "a8" at square a8.
Use the letters a–h and the numbers 1–8 printed around the board if they are visible. Without them: square a1 is dark and lies at White's left; White's pieces start on ranks 1 and 2.
Answer for every image: "image" (1-based), "found" (false if there is no chessboard), and the four corners.`;
}

export const СХЕМА_КЛЕТОК = {
    type: 'OBJECT',
    properties: {
        squares: {
            type: 'ARRAY',
            items: {
                type: 'OBJECT',
                properties: {
                    sheet: { type: 'INTEGER' },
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

export function вопросКлеток(листов = 1) {
    return `${листов > 1 ? `The ${листов} images are` : 'The image is'} a chessboard cut into labelled tiles. Each tile shows one square — outlined in red at the bottom of the tile, its name written inside it — and the space above that square, because the pieces are tall.
For every tile tell what stands on the outlined square: K Q R B N P for white pieces, k q r b n p for black pieces, "." if the square is empty.
Judge by the base of the piece: a tall piece whose base stands on another square only reaches into this tile from below and belongs to that other square. White pieces are light wood, black pieces are dark wood. The king is the tallest piece with a cross, the queen has a crown, the bishop a slit top, the rook a battlement top, the knight a horse head, the pawn is the smallest with a ball top.
Answer for every tile: "sheet" (the 1-based image number), "sq" (the name written on the tile), "piece", and "unsure": true if you are not sure.`;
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

/**
 * Углы снимка — в раскладку: какой угол слева сверху и т. д., и какое поле
 * в каждой клетке выпрямленной доски.
 *
 * Выпрямленная доска повёрнута как снимок: верх снимка — верх доски. Так
 * фигуры на ней торчат вверх, как на фото, и место над клеткой — над ней.
 *
 * @param {{a1, h1, h8, a8}} углы — [x, y] в долях снимка (0…1)
 * @returns {null | { точки: [ЛВ, ПВ, ПН, ЛН], клетки: string[8][8], внизу }}
 *   клетки[ряд][столбец] — поле; внизу — чья сторона у нижнего края снимка
 */
export function раскладка(углы) {
    const имена = Object.keys(УГЛЫ);
    if (!имена.every((и) => Array.isArray(углы?.[и]) && углы[и].every(Number.isFinite))) return null;

    // Сверху — две точки с меньшим y, из них левая — меньший x
    const по = имена.map((и) => ({ и, x: углы[и][0], y: углы[и][1] })).sort((а, б) => а.y - б.y);
    const верх = по.slice(0, 2).sort((а, б) => а.x - б.x);
    const низ = по.slice(2).sort((а, б) => а.x - б.x);
    const [лв, пв, пн, лн] = [верх[0], верх[1], низ[1], низ[0]];

    // Соседние углы доски различаются одной координатой — иначе подписи спутаны
    const д = (а, б) => УГЛЫ[а.и].filter((ч, к) => ч !== УГЛЫ[б.и][к]).length;
    if (д(лв, пв) !== 1 || д(пв, пн) !== 1 || д(пн, лн) !== 1 || д(лн, лв) !== 1) return null;

    const клетки = [];
    for (let ряд = 0; ряд < 8; ряд++) {
        клетки.push([]);
        for (let столбец = 0; столбец < 8; столбец++) {
            const u = (столбец + 0.5) / 8;
            const v = (ряд + 0.5) / 8;
            const т = [0, 1].map((к) => (1 - u) * (1 - v) * УГЛЫ[лв.и][к] + u * (1 - v) * УГЛЫ[пв.и][к]
                + u * v * УГЛЫ[пн.и][к] + (1 - u) * v * УГЛЫ[лн.и][к]);
            клетки[ряд].push(`${ВЕРТИКАЛИ[Math.floor(т[0])]}${Math.floor(т[1]) + 1}`);
        }
    }

    // Нижний край снимка — горизонталь 1 (белые) или 8 (чёрные), или вертикаль
    const нижние = [лн.и, пн.и];
    const внизу = нижние.every((и) => и.endsWith('1')) ? 'white' : нижние.every((и) => и.endsWith('8')) ? 'black' : 'white';

    return {
        точки: [лв, пв, пн, лн].map((т) => [т.x, т.y]),
        клетки,
        внизу
    };
}

/** Ответ об углах — в раскладки по снимкам (null, где доски нет или углы негодны). */
export function разобратьУглы(ответ, снимков) {
    const итог = new Array(снимков).fill(null);
    for (const о of Array.isArray(ответ?.images) ? ответ.images : []) {
        const i = Number(о?.image) - 1;
        if (!(i >= 0 && i < снимков) || о.found === false) continue;

        const углы = {};
        for (const и of Object.keys(УГЛЫ)) {
            const т = о[и];
            if (Array.isArray(т) && т.length === 2) углы[и] = [Number(т[1]) / 1000, Number(т[0]) / 1000];
        }
        итог[i] = раскладка(углы);
    }
    return итог;
}

// ================== ОТВЕТЫ ПО КЛЕТКАМ ==================

const КОДЫ = { k: 'K', q: 'Q', r: 'R', b: 'B', n: 'N', p: 'P' };

function код(знак) {
    const з = String(знак ?? '').trim();
    if (!з || з === '.' || з === '-') return '';
    const ф = КОДЫ[з[0].toLowerCase()];
    if (!ф) return null;
    return (з[0] === з[0].toUpperCase() ? 'w' : 'b') + ф;
}

/**
 * Ответы по клеткам со всех снимков — в одну расстановку.
 *
 * Голосование по клетке: больше всего голосов — то и стоит. Ничья или
 * незнакомый знак — клетка неуверенная, и берётся ответ первого снимка, где
 * клетка была. Неуверенность, названная моделью, — тоже отметка.
 *
 * @param {Array<object>} ответы — по ответу модели на снимок (СХЕМА_КЛЕТОК)
 * @returns {{ расстановка, сомнительные: string[] }}
 */
export function свестиКлетки(ответы) {
    const голоса = new Map();
    const сомнительные = new Set();

    for (const ответ of ответы) {
        for (const о of Array.isArray(ответ?.squares) ? ответ.squares : []) {
            const поле = String(о?.sq ?? '').trim().toLowerCase();
            if (!/^[a-h][1-8]$/.test(поле)) continue;
            const к = код(о.piece);
            if (к === null) {
                сомнительные.add(поле);
                continue;
            }
            if (!голоса.has(поле)) голоса.set(поле, []);
            голоса.get(поле).push(к);
            if (о.unsure) сомнительные.add(поле);
        }
    }

    const расстановка = {};
    for (const [поле, список] of голоса) {
        const счёт = new Map();
        for (const к of список) счёт.set(к, (счёт.get(к) || 0) + 1);
        const лучшие = [...счёт.entries()].sort((а, б) => б[1] - а[1]);
        if (лучшие.length > 1 && лучшие[0][1] === лучшие[1][1]) сомнительные.add(поле);
        const выбор = лучшие.length > 1 && лучшие[0][1] === лучшие[1][1] ? список[0] : лучшие[0][0];
        if (выбор) расстановка[поле] = выбор;
    }

    return { расстановка, сомнительные: [...сомнительные] };
}

// ================== ХОЛСТЫ ==================

/** Снимок в пиксели — один раз на чтение. */
async function пиксели(снимок) {
    const картинка = await new Promise((готово, отказ) => {
        const к = new Image();
        к.onload = () => готово(к);
        к.onerror = () => отказ(new Error('Снимок не открылся'));
        к.src = снимок.адрес;
    });
    const холст = document.createElement('canvas');
    холст.width = картинка.naturalWidth;
    холст.height = картинка.naturalHeight;
    const к = холст.getContext('2d');
    к.drawImage(картинка, 0, 0);
    return к.getImageData(0, 0, холст.width, холст.height);
}

/**
 * Выпрямить доску и нарезать листы клеток (Р-38).
 *
 * Выпрямленная доска — 8×8 клеток по КЛЕТКА точек и сверху ещё НАД клетки
 * поля: там видны фигуры верхнего ряда. Лист — 4 ряда клеток, у каждой —
 * она сама и место над ней, обведённое основание и подпись поля; между
 * клетками зазор, чтобы фигура соседнего ряда не сливалась с этой.
 *
 * @returns {Promise<Array<{ mime, data, адрес }>>} два листа: ряды 1–4 и 5–8 снимка
 */
export async function нарисоватьЛисты(снимок, р) {
    const исх = await пиксели(снимок);
    const точкиПикс = р.точки.map(([x, y]) => [x * исх.width, y * исх.height]);
    const h = гомография([[0, 0], [1, 0], [1, 1], [0, 1]], точкиПикс);

    const С = КЛЕТКА;
    const поле = Math.round(НАД * С);
    const W = 8 * С;
    const H = поле + 8 * С;

    const выпрямлено = new ImageData(W, H);
    for (let py = 0; py < H; py++) {
        const v = (py - поле) / (8 * С);
        for (let px = 0; px < W; px++) {
            const [x, y] = применить(h, px / (8 * С), v);
            const sx = Math.round(x);
            const sy = Math.round(y);
            const i = (py * W + px) * 4;
            if (sx < 0 || sy < 0 || sx >= исх.width || sy >= исх.height) {
                выпрямлено.data[i + 3] = 255;
                continue;
            }
            const j = (sy * исх.width + sx) * 4;
            выпрямлено.data[i] = исх.data[j];
            выпрямлено.data[i + 1] = исх.data[j + 1];
            выпрямлено.data[i + 2] = исх.data[j + 2];
            выпрямлено.data[i + 3] = 255;
        }
    }

    const доска = document.createElement('canvas');
    доска.width = W;
    доска.height = H;
    доска.getContext('2d').putImageData(выпрямлено, 0, 0);

    const ЗАЗОР = 8;
    const высота = поле + С;
    const листы = [];

    for (const ряды of [[0, 1, 2, 3], [4, 5, 6, 7]]) {
        const лист = document.createElement('canvas');
        лист.width = 8 * (С + ЗАЗОР);
        лист.height = ряды.length * (высота + ЗАЗОР);
        const к = лист.getContext('2d');
        к.fillStyle = '#fff';
        к.fillRect(0, 0, лист.width, лист.height);

        ряды.forEach((ряд, r) => {
            for (let столбец = 0; столбец < 8; столбец++) {
                const x = столбец * (С + ЗАЗОР);
                const y = r * (высота + ЗАЗОР);
                к.drawImage(доска, столбец * С, ряд * С, С, высота, x, y, С, высота);

                // Основание — обвести, имя поля — вписать в него
                к.strokeStyle = '#e01010';
                к.lineWidth = 3;
                к.strokeRect(x + 1.5, y + поле + 1.5, С - 3, С - 3);
                к.font = 'bold 18px sans-serif';
                к.fillStyle = '#e01010';
                к.fillText(р.клетки[ряд][столбец], x + 5, y + поле + С - 7);
            }
        });

        const адрес = лист.toDataURL('image/jpeg', 0.9);
        листы.push({ mime: 'image/jpeg', data: адрес.slice(адрес.indexOf(',') + 1), адрес });
    }

    return листы;
}
