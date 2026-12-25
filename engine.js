/* Pure JS chess engine: legal move generation, rules, FEN, evaluation.
 * Board: 0..63, a1 = 0, h8 = 63. piece: {type, color} or null. color: 'w' | 'b'.
 */

const FILES = 'abcdefgh';
const RANKS = '87654321';
const START_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

function makeBoard(fen) {
  const board = new Array(64).fill(null);
  const parts = fen.split(' ');
  const rows = parts[0].split('/');
  for (let r = 0; r < 8; r++) {
    let f = 0;
    for (const ch of rows[r]) {
      if (ch >= '1' && ch <= '8') {
        f += parseInt(ch, 10);
      } else {
        const color = ch === ch.toUpperCase() ? 'w' : 'b';
        const type = ch.toLowerCase();
        board[(7 - r) * 8 + f] = { type, color };
        f++;
      }
    }
  }
  return board;
}

function squareName(idx) {
  return 'abcdefgh'[idx % 8] + (Math.floor(idx / 8) + 1);
}
function parseEpToIndex(ep) {
  if (!ep || ep === '-' || ep === '-') return -1;
  const f = 'abcdefgh'.indexOf(ep[0]);
  const r = 8 - parseInt(ep[1], 10); // rank 1 -> row 0
  return r * 8 + f;
}

function boardToFen(board, turn, castling, ep, halfmove, fullmove) {
  const rows = [];
  for (let r = 7; r >= 0; r--) {
    let row = '';
    let empty = 0;
    for (let f = 0; f < 8; f++) {
      const p = board[r * 8 + f];
      if (!p) {
        empty++;
      } else {
        if (empty) { row += empty; empty = 0; }
        row += p.color === 'w' ? p.type.toUpperCase() : p.type;
      }
    }
    if (empty) row += empty;
    rows.push(row);
  }
  const epStr = (ep == null || ep === -1 || ep === '-') ? '-' : squareName(ep);
  return `${rows.join('/')} ${turn} ${castling} ${epStr} ${halfmove} ${fullmove}`;
}

const PIECE_VALUES = { p: 100, n: 320, b: 330, r: 500, q: 900, k: 20000 };

const KNIGHT_MOVES = [[1, 2], [2, 1], [2, -1], [1, -2], [-1, -2], [-2, -1], [-2, 1], [-1, 2]];
const KING_MOVES = [[1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1], [0, -1], [1, -1]];
const BISHOP_DIRS = [[1, 1], [1, -1], [-1, 1], [-1, -1]];
const ROOK_DIRS = [[1, 0], [-1, 0], [0, 1], [0, -1]];
const QUEEN_DIRS = [...BISHOP_DIRS, ...ROOK_DIRS];

function inBounds(f, r) { return f >= 0 && f < 8 && r >= 0 && r < 8; }

function opponents(color) { return color === 'w' ? 'b' : 'w'; }

function generatePseudoMoves(board, from) {
  const piece = board[from];
  if (!piece) return [];
  const f = from % 8;
  const r = Math.floor(from / 8);
  const moves = [];

  const addSlide = (dirs, oneStepOnly) => {
    for (const [df, dr] of dirs) {
      let nf = f + df;
      let nr = r + dr;
      while (inBounds(nf, nr)) {
        const target = nr * 8 + nf;
        const t = board[target];
        if (!t) {
          moves.push({ from, to: target, flags: '' });
        } else {
          if (t.color !== piece.color) moves.push({ from, to: target, flags: 'capture' });
          break;
        }
        if (oneStepOnly) break;
        nf += df;
        nr += dr;
      }
    }
  };

  switch (piece.type) {
    case 'p': {
      const dir = piece.color === 'w' ? 1 : -1;
      const startRow = piece.color === 'w' ? 1 : 6;
      const promoRow = piece.color === 'w' ? 7 : 0;
      const one = r + dir;
      if (inBounds(f, one)) {
        const t = board[one * 8 + f];
        if (!t) {
          if (one === promoRow) {
            for (const promo of ['q', 'r', 'b', 'n']) moves.push({ from, to: one * 8 + f, flags: 'promo:' + promo });
          } else {
            moves.push({ from, to: one * 8 + f, flags: '' });
            const two = r + 2 * dir;
            if (r === startRow && !board[two * 8 + f]) moves.push({ from, to: two * 8 + f, flags: 'double' });
          }
        }
        for (const df of [-1, 1]) {
          const nf = f + df;
          if (!inBounds(nf, one)) continue;
          const target = one * 8 + nf;
          const t = board[target];
          if (t && t.color !== piece.color) {
            if (one === promoRow) {
              for (const promo of ['q', 'r', 'b', 'n']) moves.push({ from, to: target, flags: 'capture:promo:' + promo });
            } else {
              moves.push({ from, to: target, flags: 'capture' });
            }
          }
        }
      }
      break;
    }
    case 'n':
      for (const [df, dr] of KNIGHT_MOVES) {
        const nf = f + df;
        const nr = r + dr;
        if (!inBounds(nf, nr)) continue;
        const target = nr * 8 + nf;
        const t = board[target];
        if (!t || t.color !== piece.color) moves.push({ from, to: target, flags: t ? 'capture' : '' });
      }
      break;
    case 'b':
      addSlide(BISHOP_DIRS);
      break;
    case 'r':
      addSlide(ROOK_DIRS);
      break;
    case 'q':
      addSlide(QUEEN_DIRS);
      break;
    case 'k':
      for (const [df, dr] of KING_MOVES) {
        const nf = f + df;
        const nr = r + dr;
        if (!inBounds(nf, nr)) continue;
        const target = nr * 8 + nf;
        const t = board[target];
        if (!t || t.color !== piece.color) moves.push({ from, to: target, flags: t ? 'capture' : '' });
      }
      break;
  }
  return moves;
}

function isAttacked(board, square, byColor) {
  const f = square % 8;
  const r = Math.floor(square / 8);

  // pawns
  const pawnDir = byColor === 'w' ? -1 : 1;
  for (const df of [-1, 1]) {
    const pf = f + df;
    const pr = r + pawnDir;
    if (inBounds(pf, pr) && board[pr * 8 + pf]?.type === 'p' && board[pr * 8 + pf].color === byColor) return true;
  }

  // knights
  for (const [df, dr] of KNIGHT_MOVES) {
    const nf = f + df;
    const nr = r + dr;
    if (!inBounds(nf, nr)) continue;
    const p = board[nr * 8 + nf];
    if (p && p.type === 'n' && p.color === byColor) return true;
  }

  // king
  for (const [df, dr] of KING_MOVES) {
    const nf = f + df;
    const nr = r + dr;
    if (!inBounds(nf, nr)) continue;
    const p = board[nr * 8 + nf];
    if (p && p.type === 'k' && p.color === byColor) return true;
  }

  // sliders
  for (const dirs of [BISHOP_DIRS, ROOK_DIRS, QUEEN_DIRS]) {
    for (const [df, dr] of dirs) {
      let nf = f + df;
      let nr = r + dr;
      while (inBounds(nf, nr)) {
        const p = board[nr * 8 + nf];
        if (p) {
          if (p.color === byColor) {
            if (p.type === 'b' || p.type === 'q') {
              if (dirs === BISHOP_DIRS || dirs === QUEEN_DIRS) return true;
            }
            if (p.type === 'r' || p.type === 'q') {
              if (dirs === ROOK_DIRS || dirs === QUEEN_DIRS) return true;
            }
          }
          break;
        }
        nf += df;
        nr += dr;
      }
    }
  }
  return false;
}

function findKings(board) {
  const kings = {};
  for (let i = 0; i < 64; i++) {
    const p = board[i];
    if (p && p.type === 'k') kings[p.color] = i;
  }
  return kings;
}

function inCheck(board, color) {
  const kings = findKings(board);
  const king = kings[color];
  if (king === undefined) return false;
  return isAttacked(board, king, opponents(color));
}

function applyMove(board, move) {
  const b = board.slice();
  const piece = b[move.from];
  b[move.from] = null;
  if (move.flags.includes('en-passant')) {
    const capturedRow = Math.floor(move.from / 8);
    const epSquare = capturedRow * 8 + (move.to % 8);
    b[epSquare] = null;
  }
  if (move.flags.includes('capture') && !move.flags.includes('en-passant')) {
    b[move.to] = { type: piece.type, color: piece.color }; // placeholder, overwritten below
  }
  let promo = null;
  if (move.flags.includes('capture:promo')) promo = move.flags.split(':')[2]; // 'capture:promo:q'
  else if (move.flags.includes('promo:')) promo = move.flags.split(':')[1]; // 'promo:q'
  b[move.to] = { type: promo || piece.type, color: piece.color };
  return b;
}

function makeMove(board, turn, move) {
  const newBoard = applyMove(board, move);
  let newTurn = turn === 'w' ? 'b' : 'w';
  let nextBoard = newBoard;

  if (move.flags.includes('castle')) {
    const side = move.flags.split(':')[1];
    const homeRow = board[move.from].color === 'w' ? 0 : 7;
    const rookFrom = side === 'K' ? homeRow * 8 + 7 : homeRow * 8;
    const rookTo = side === 'K' ? homeRow * 8 + 5 : homeRow * 8 + 3;
    nextBoard[rookFrom] = null;
    nextBoard[rookTo] = { type: 'r', color: board[move.from].color };
  }

  let rights = (move.castlingRights || '');
  if (board[move.from].type === 'k') {
    rights = board[move.from].color === 'w' ? rights.replace(/[KQ]/g, '') : rights.replace(/[kq]/g, '');
  }
  if (move.flags.includes('capture')) {
    const cap = board[move.to];
    if (cap) {
      if (cap.type === 'r') {
        if (cap.color === 'w') rights = rights.replace(/[KQ]/g, '');
        else rights = rights.replace(/[kq]/g, '');
      }
      if (cap.type === 'q') {
        if (cap.color === 'w') rights = rights.replace(/Q/g, '');
        else rights = rights.replace(/q/g, '');
      }
    }
  }
  let ep = -1;
  if (move.flags.includes('double')) {
    ep = move.from + (board[move.from].color === 'w' ? 8 : -8);
  }

  return { board: nextBoard, turn: newTurn, castling: rights, ep };
}

function generateCastlingMoves(board, turn, castling, ep) {
  const moves = [];
  const kings = findKings(board);
  const king = kings[turn];
  if (king === undefined) return moves;
  const f = king % 8;
  const r = Math.floor(king / 8);
  const homeRow = turn === 'w' ? 0 : 7;
  if (r !== homeRow || f !== 4) return moves;

  if (castling.includes('K') && f === 4 && r === homeRow) {
    if (!isAttacked(board, king, opponents(turn))
      && !isAttacked(board, king + 1, opponents(turn))
      && !isAttacked(board, king + 2, opponents(turn))
      && !board[homeRow * 8 + 6]
      && !board[homeRow * 8 + 5]
      && board[homeRow * 8 + 7]
      && board[homeRow * 8 + 7].type === 'r'
      && board[homeRow * 8 + 7].color === turn) {
      moves.push({ from: king, to: king + 2, flags: 'castle:K', castlingRights: castling });
    }
  }
  if (castling.includes('Q') && f === 4 && r === homeRow) {
    if (!isAttacked(board, king, opponents(turn))
      && !isAttacked(board, king - 1, opponents(turn))
      && !isAttacked(board, king - 2, opponents(turn))
      && !board[homeRow * 8 + 1]
      && !board[homeRow * 8 + 2]
      && !board[homeRow * 8 + 3]
      && board[homeRow * 8 + 0]
      && board[homeRow * 8 + 0].type === 'r'
      && board[homeRow * 8 + 0].color === turn) {
      moves.push({ from: king, to: king - 2, flags: 'castle:Q', castlingRights: castling });
    }
  }
  return moves;
}

function generateEnPassantMoves(board, turn, ep, castling) {
  const moves = [];
  if (!ep || ep < 0) return moves;
  const dir = turn === 'w' ? 1 : -1;
  const epRow = Math.floor(ep / 8);
  for (const df of [-1, 1]) {
    const pf = (ep % 8) + df;
    const from = (epRow - dir) * 8 + pf;
    const p = board[from];
    if (p && p.type === 'p' && p.color === turn) {
      moves.push({ from, to: ep, flags: 'en-passant', castlingRights: castling });
    }
  }
  return moves;
}

function generateLegalMoves(board, turn, castling, ep) {
  const pseudo = [];
  for (let i = 0; i < 64; i++) {
    const p = board[i];
    if (p && p.color === turn) {
      const pm = generatePseudoMoves(board, i);
      for (const m of pm) {
        if (m.flags.includes('en-passant')) continue;
        pseudo.push({ ...m, castlingRights: castling });
      }
    }
  }
  pseudo.push(...generateEnPassantMoves(board, turn, ep, castling));
  pseudo.push(...generateCastlingMoves(board, turn, castling, ep));
  const legal = [];
  for (const m of pseudo) {
    const next = makeMove(board, turn, m);
    if (!inCheck(next.board, turn)) legal.push(m);
  }
  return legal;
}

function parseFen(fen) {
  const parts = fen.trim().split(/\s+/);
  return {
    board: makeBoard(fen),
    turn: parts[1] || 'w',
    castling: parts[2] || '-',
    ep: parseEpToIndex(parts[3] || '-'),
    halfmove: parseInt(parts[4] || '0', 10),
    fullmove: parseInt(parts[5] || '1', 10),
  };
}

function isStalemateOrCheckmate(state) {
  const moves = generateLegalMoves(state.board, state.turn, state.castling, state.ep);
  if (moves.length > 0) return { over: false, moves };
  const check = inCheck(state.board, state.turn);
  return { over: true, checkmate: check, stalemate: !check, moves: [] };
}

function evaluate(board, color) {
  // Simple material + piece-square + mobility-ish eval from perspective of `color`.
  let score = 0;
  const pawns = { w: [0, 0, 0, 0, 0, 0, 0, 0], b: [0, 0, 0, 0, 0, 0, 0, 0] };
  const knight = { w: [0,0,0,0,0,0,0,0], b: [0,0,0,0,0,0,0,0] };
  const bishop = { w: [0,0,0,0,0,0,0,0], b: [0,0,0,0,0,0,0,0] };
  const rook = { w: [0,0,0,0,0,0,0,0], b: [0,0,0,0,0,0,0,0] };
  const queen = { w: [0,0,0,0,0,0,0,0], b: [0,0,0,0,0,0,0,0] };
  // Basic centralization tables (rank 0..7 from white's view)
  const pst = {
    n: [ [-50,-40,-30,-30,-30,-30,-40,-50],
         [-40,-20,0,0,0,0,-20,-40],
         [-30,0,10,15,15,10,0,-30],
         [-30,5,15,20,20,15,5,-30],
         [-30,0,15,20,20,15,0,-30],
         [-30,5,10,15,15,10,5,-30],
         [-40,-20,0,5,5,0,-20,-40],
         [-50,-40,-30,-30,-30,-30,-40,-50] ],
    b: [ [-20,-10,-10,-10,-10,-10,-10,-20],
         [-10,0,0,0,0,0,0,-10],
         [-10,0,5,10,10,5,0,-10],
         [-10,5,5,10,10,5,5,-10],
         [-10,0,10,10,10,10,0,-10],
         [-10,10,10,10,10,10,10,-10],
         [-10,5,0,0,0,0,5,-10],
         [-20,-10,-10,-10,-10,-10,-10,-20] ],
    r: [ [0,0,0,0,0,0,0,0],
         [5,10,10,10,10,10,10,5],
         [-5,0,0,0,0,0,0,-5],
         [-5,0,0,0,0,0,0,-5],
         [-5,0,0,0,0,0,0,-5],
         [-5,0,0,0,0,0,0,-5],
         [-5,0,0,0,0,0,0,-5],
         [0,0,0,5,5,0,0,0] ],
    q: [ [20,30,20,10,0,20,30,20],
         [10,10,0,0,0,0,10,10],
         [20,20,10,0,0,10,20,20],
         [10,10,0,0,0,0,10,10],
         [20,10,0,0,0,0,10,20],
         [10,20,10,10,10,10,20,10],
         [10,20,0,10,10,0,20,10],
         [20,30,20,10,0,20,30,20] ],
    p: [ [0,0,0,0,0,0,0,0],
         [0,0,0,0,0,0,0,0],
         [0,0,0,0,0,0,0,0],
         [0,0,0,0,0,0,0,0],
         [0,0,0,0,0,0,0,0],
         [0,0,0,0,0,0,0,0],
         [0,0,0,0,0,0,0,0],
         [0,0,0,0,0,0,0,0] ]
  };

  for (let i = 0; i < 64; i++) {
    const p = board[i];
    if (!p) continue;
    const f = i % 8;
    const r = Math.floor(i / 8);
    const sign = p.color === 'w' ? 1 : -1;
    let val = PIECE_VALUES[p.type];
    if (p.type === 'p') {
      const pawnRow = p.color === 'w' ? r : 7 - r;
      val += 10 * pawnRow;
      if (pawnRow === 7 || pawnRow === 0) val += 200; // about to promote
    }
    if (pst[p.type]) {
      const table = pst[p.type];
      val += sign * table[r][f];
      // pawn on open/semi-open files small bonus
      if (p.type === 'p') {
        const file = f;
        const hasFriend = board[r * 8 + (file > 0 ? file - 1 : file)]?.type === 'p' && board[r * 8 + (file > 0 ? file - 1 : file)].color === p.color;
        const hasEnemy = board[r * 8 + (file < 7 ? file + 1 : file)]?.type === 'p' && board[r * 8 + (file < 7 ? file + 1 : file)].color !== p.color;
        if (!hasFriend && !hasEnemy) val += sign * 15;
      }
    }
    score += sign * val;
  }
  return score * (color === 'w' ? 1 : -1);
}

// Negamax with alpha-beta and iterative deepening.
function searchPosition(state, depth, alpha, beta, colorToMove, stats) {
  stats.nodes++;
  const legal = generateLegalMoves(state.board, state.turn, state.castling, state.ep);
  if (legal.length === 0) {
    if (inCheck(state.board, state.turn)) return -100000 - depth; // checkmate
    return 0; // stalemate
  }
  if (depth === 0) {
    return evaluate(state.board, colorToMove);
  }

  let best = -Infinity;
  // ordering: captures/promotions first (simple MVV)
  legal.sort((a, b) => {
    const sa = moveScore(state.board, a);
    const sb = moveScore(state.board, b);
    return sb - sa;
  });

  for (const move of legal) {
    const next = makeMove(state.board, state.turn, move);
    const child = {
      board: next.board,
      turn: next.turn,
      castling: next.castling,
      ep: next.ep,
    };
    const score = -searchPosition(child, depth - 1, -beta, -alpha, opponents(state.turn), stats);
    if (score > best) best = score;
    if (best > alpha) alpha = best;
    if (alpha >= beta) break;
  }
  return best;
}

function moveScore(board, move) {
  let s = 0;
  if (move.flags.includes('capture') || move.flags.includes('capture:promo')) {
    const target = board[move.to];
    const victim = target ? PIECE_VALUES[target.type] : 0;
    s += 10 * victim;
    if (move.flags.includes('promo') || move.flags.includes('capture:promo')) s += 300;
  }
  if (move.flags.includes('castle')) s += 50;
  return s;
}

function findBestMove(fen, depth, randomized = false) {
  const state = parseFen(fen);
  const stats = { nodes: 0 };
  const legal = generateLegalMoves(state.board, state.turn, state.castling, state.ep);
  if (legal.length === 0) return null;
  if (randomized && Math.random() < 0.15) {
    return legal[Math.floor(Math.random() * legal.length)];
  }
  let bestMove = legal[0];
  let bestScore = -Infinity;
  // order moves by capture/promo for better pruning
  legal.sort((a, b) => moveScore(state.board, b) - moveScore(state.board, a));
  for (const move of legal) {
    const next = makeMove(state.board, state.turn, move);
    const child = { board: next.board, turn: next.turn, castling: next.castling, ep: next.ep };
    const score = -searchPosition(child, depth - 1, -Infinity, -Infinity, opponents(state.turn), stats);
    if (score > bestScore) {
      bestScore = score;
      bestMove = move;
    }
  }
  return bestMove;
}

function fenFromMove(state, move) {
  const next = makeMove(state.board, state.turn, move);
  return boardToFen(next.board, next.turn, next.castling, next.ep, 0, 0);
}

// CommonJS export (Node) and browser global
const api = {
  START_FEN,
  makeBoard,
  boardToFen,
  parseFen,
  generatePseudoMoves,
  generateLegalMoves,
  isAttacked,
  inCheck,
  makeMove,
  findBestMove,
  evaluate,
  fenFromMove,
  PIECE_VALUES,
};

if (typeof module !== 'undefined' && module.exports) module.exports = api;
if (typeof window !== 'undefined') window.ChessEngine = api;