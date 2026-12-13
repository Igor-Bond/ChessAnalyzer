/**
 * Позиция с фото: доска на снимке → расстановка для свободной доски (Р-35).
 *
 * Модель описывает доску так, как видит её на снимке: восемь рядов сверху
 * вниз, клетки слева направо, — и говорит, какая сторона внизу. Названия
 * полей из этого считает код, а не модель: перевести «третья клетка второго
 * ряда» в «c7» модель путает чаще, чем различает фигуры, особенно когда
 * чёрные снизу.
 *
 * Прочитанное — только черновик. Открывается он в редакторе расстановки:
 * неуверенные клетки обведены, повёрнутую доску поворачивают кнопкой, и
 * к доигрышу позиция идёт лишь после проверки правилами (playout.js).
 * Диаграммы из книг и с экрана читаются надёжно; живая доска на фото —
 * хуже, и сильнее всего — снятая сбоку под углом.
 */

const ВЕРТИКАЛИ = 'abcdefgh';

/** Буква фигуры (K Q R B N P, строчная — чёрная) → код расстановки (wK, bP). */
const ФИГУРЫ = { k: 'K', q: 'Q', r: 'R', b: 'B', n: 'N', p: 'P' };

export const СХЕМА_ДОСКИ = {
    type: 'OBJECT',
    properties: {
        found: { type: 'BOOLEAN' },
        rows: { type: 'ARRAY', items: { type: 'STRING' } },
        bottom: { type: 'STRING' },
        toMove: { type: 'STRING' },
        unsure: {
            type: 'ARRAY',
            items: { type: 'ARRAY', items: { type: 'INTEGER' } }
        }
    },
    required: ['found', 'rows', 'bottom']
};

/** Вопрос модели — по-английски, как и для бланка (scoresheet.js). */
export function вопросДоски(снимков = 1) {
    const несколько = снимков > 1
        ? `
The ${снимков} images show the SAME position from different angles. Combine them: a piece hidden or unclear in one image may be clearly visible in another. Describe the board as it appears in the FIRST image (its top, bottom, left and right), and use the other images only to decide what stands on each square. Mark as "unsure" the squares where the images disagree.`
        : '';

    return `The image shows a chess position: a photo of a physical board, a printed diagram or a screenshot.${несколько}
Describe the board exactly as it appears in the image. If there is no chessboard, answer "found": false.

- "rows": 8 strings of exactly 8 characters, the rows of the board from the TOP edge of the image to the BOTTOM edge, each row read from LEFT to RIGHT. Use K Q R B N P for white pieces, k q r b n p for black pieces and "." for an empty square.
- "bottom": whose side is at the bottom edge of the image — "white" or "black". Use the coordinates printed on the board if they are visible (rank 1 is White's side, file a is on White's left). Without coordinates: the square in the bottom-right corner is always a light square for the player sitting at the bottom; diagrams usually show White at the bottom; on a real board look where most white pieces and pawns stand.
- "toMove": "white" or "black" only if the image says it (a caption like "White to move", "Weiß am Zug", a move marker); otherwise "unknown".
- "unsure": the squares you are not sure about, as [row, column] pairs of 0-based indexes into "rows" (0 = top row, 0 = leftmost square).

Look at every square separately and count the pieces of each kind. Do not invent pieces that are not visible and do not "correct" a position that looks unusual — copy what is on the board.`;
}

/**
 * Поле по месту на снимке: ряд сверху, клетка слева, кто внизу.
 *
 * Белые внизу — верхний ряд восьмая горизонталь, левая клетка вертикаль a;
 * чёрные внизу — наоборот: сверху первая, слева h.
 */
export function полеНаСнимке(ряд, клетка, внизу = 'white') {
    return внизу === 'black'
        ? `${ВЕРТИКАЛИ[7 - клетка]}${ряд + 1}`
        : `${ВЕРТИКАЛИ[клетка]}${8 - ряд}`;
}

/**
 * Ответ модели — в расстановку.
 *
 * Ряд не той длины не выбрасывается: лишнее отрезается, недостающее —
 * пустые клетки, и весь ряд отмечается неуверенным. Незнакомый знак —
 * пустая клетка, тоже с отметкой: человек увидит, куда смотреть.
 *
 * @returns {{ найдено: boolean, расстановка: Object<string,string>,
 *   очередь: 'w'|'b'|null, внизу: 'white'|'black', сомнительные: string[] }}
 */
export function разобратьДоску(ответ) {
    const внизу = ответ?.bottom === 'black' ? 'black' : 'white';
    const ряды = Array.isArray(ответ?.rows) ? ответ.rows.slice(0, 8) : [];
    const расстановка = {};
    const сомнительные = new Set();

    if (ответ?.found === false || !ряды.length) {
        return { найдено: false, расстановка, очередь: null, внизу, сомнительные: [] };
    }

    for (let р = 0; р < 8; р++) {
        const ряд = String(ряды[р] ?? '').replace(/\s/g, '');
        const кривой = ряд.length !== 8;

        for (let к = 0; к < 8; к++) {
            const поле = полеНаСнимке(р, к, внизу);
            const знак = ряд[к];
            if (кривой) сомнительные.add(поле);
            if (!знак || знак === '.' || знак === '-' || знак === '0') continue;

            const фигура = ФИГУРЫ[знак.toLowerCase()];
            if (!фигура) {
                сомнительные.add(поле);
                continue;
            }
            расстановка[поле] = (знак === знак.toUpperCase() ? 'w' : 'b') + фигура;
        }
    }

    for (const пара of Array.isArray(ответ?.unsure) ? ответ.unsure : []) {
        const [р, к] = Array.isArray(пара) ? пара.map(Number) : [];
        if (Number.isInteger(р) && Number.isInteger(к) && р >= 0 && р < 8 && к >= 0 && к < 8) {
            сомнительные.add(полеНаСнимке(р, к, внизу));
        }
    }

    const очередь = ответ?.toMove === 'white' ? 'w' : ответ?.toMove === 'black' ? 'b' : null;
    return { найдено: true, расстановка, очередь, внизу, сомнительные: [...сомнительные] };
}

/**
 * Повернуть расстановку на четверть оборота по часовой — если модель
 * ошиблась, какая сторона внизу или сбоку. Четыре нажатия — как было.
 */
export function повернуть(расстановка) {
    const итог = {};
    for (const [поле, фигура] of Object.entries(расстановка)) {
        const x = ВЕРТИКАЛИ.indexOf(поле[0]);
        const y = Number(поле[1]) - 1;
        итог[`${ВЕРТИКАЛИ[y]}${8 - x}`] = фигура;
    }
    return итог;
}
