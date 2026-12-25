/* Chess vs Stockfish bot. Pure HTML/CSS/JS. No build step. */

(function () {
  'use strict';

  const Engine = window.ChessEngine;
  const START_FEN = Engine.START_FEN;

  // ---------- Piece SVG sprites (solid, Material-ish) ----------
  // Each glyph drawn as a path set; color controlled by CSS via currentColor/stroke.
  const PIECE_SVGS = {
    k: '<path d="M12 2l1.6 3.2 3.6-.5-1.2 3.5 3.1 1.4-2.4 2.6 1 3.5-3.9-2.1-3.9 2.1 1-3.5-2.4-2.6 3.1-1.4-1.2-3.5 3.6.5z"/><circle cx="12" cy="18.2" r="2.4"/><path d="M12 21.5v1.5M5 6.5l-1.2 2.2M19 6.5l1.2 2.2"/>',
    q: '<path d="M12 2l2.2 4.2 4.8-.7-1.7 4.4 4 2.1-3.2 3.2 1 4.5-4.3-2.6-4.3 2.6 1-4.5-3.2-3.2 4-2.1-1.7-4.4z"/><circle cx="12" cy="18.5" r="2.2"/>',
    r: '<path d="M5 3h3v3h2V3h2v3h2V3h3v16H5V3z"/><path d="M4 21h16M7 19v-3h10v3"/><path d="M8 6h.01M16 6h.01"/>',
    b: '<path d="M12 2l4.5 3-2 5 3.5 3-2.5 4.5-9-1 2.5-4.5-3.5-3 2-5z"/><circle cx="12" cy="18.5" r="2.3"/>',
    n: '<path d="M12 2c-2 2-3 4-3 7 0 1 .2 2 .6 3l-.9 2.4h2.2l1.6 3.2h2.4l2.2-4.4 1.4-2.9c.7-.7.4-1.6-.4-2.1l-3.2-1.4z"/><circle cx="18.5" cy="14" r="1.4"/><path d="M12 22v-1.5M9 22v-1.5"/>',
    p: '<circle cx="12" cy="5.5" r="2.6"/><path d="M12 8.5c-3 0-4.5 2.5-4.5 5.5 0 2 1.5 3.5 3 4v4h5v-4c1.5-.5 3-2 3-4 0-3-1.5-5.5-4.5-5.5z"/>',
  };

  function pieceSVG(type, color) {
    const body = PIECE_SVGS[type] || '';
    // Outline via stroke on a duplicated silhouette is complex; instead use two layers: a light "halo" and the fill.
    return (
      '<svg class="piece-svg" viewBox="0 0 24 24" aria-hidden="true">' +
      '<g class="piece-inner" fill="none" stroke="currentColor" stroke-width="1.1" stroke-linejoin="round" stroke-linecap="round">' +
      '<g fill="currentColor" stroke="currentColor" stroke-width="0.6">' + body + '</g>' +
      '</g></svg>'
    );
  }

  // ---------- Piece sets (SVG from ./piece/<set>/) ----------
  // Available sets are the folders in ./piece (each with wP..bK / bB..wK svg).
  // Loaded on demand and cached; falls back to text glyphs if unavailable (e.g. file://).
const PIECE_SET_NAMES = [
    'maestro',
  ];
  const pieceInnerCache = new Map(); // `${set}:${color}${type}` -> inner svg markup (with id="a")
  const pieceSetStatus = { loaded: null, loading: null };

  function uniquifyIds(inner, uid) {
    // Rename every internal id and all references (url(#x), xlink:href="#x", href="#x")
    // so multiple inline piece instances don't share gradient/filter ids.
    const ids = new Set();
    const idRe = /id="([^"]+)"/g;
    let m;
    while ((m = idRe.exec(inner)) !== null) ids.add(m[1]);
    let out = inner;
    ids.forEach((id) => {
      const sufs = ['url(#' + id + ')', 'xlink:href="#' + id + '"', 'href="#' + id + '"'];
      out = out.replace(new RegExp('id="' + id + '"', 'g'), 'id="' + id + '-' + uid + '"');
      sufs.forEach((ref) => {
        out = out.split(ref).join(ref.replace('#' + id, '#' + id + '-' + uid));
      });
    });
    return out;
  }

  function buildPieceSVG(inner, color, type) {
    const uid = Math.random().toString(36).slice(2, 9);
    const innerU = uniquifyIds(inner, uid);
    const cls = color === 'w' ? 'white' : 'black';
    return (
      '<svg class="piece-svg" viewBox="0 0 50 50" aria-hidden="true">' + innerU + '</svg>'
    );
  }

  function pieceEl(type, color) {
    const wrap = document.createElement('div');
    const cls = color === 'w' ? 'white' : 'black';
    wrap.className = 'piece ' + cls;
    wrap.dataset.type = type;
    wrap.dataset.color = color;
    const key = (state.settings.pieceSet || 'maestro') + ':' + color + type;
    const inner = pieceInnerCache.get(key);
    if (inner) {
      wrap.innerHTML = buildPieceSVG(inner, color, type);
    } else {
      // fallback: text glyph
      const glyph = { k: '♚', q: '♛', r: '♜', b: '♝', n: '♞', p: '♟' }[type] || '·';
      wrap.innerHTML =
        '<svg class="piece-svg" viewBox="0 0 24 24" aria-hidden="true">' +
        '<text x="12" y="12.5" text-anchor="middle" dominant-baseline="central" font-size="20" font-family="\'Segoe UI Symbol\',\'Noto Sans Symbols 2\',\'Arial Unicode MS\',serif">' + glyph + '</text>' +
        '</svg>';
    }
    return wrap;
  }

  function loadPieceSet(setName, done) {
    const typeLetters = { p: 'P', n: 'N', b: 'B', r: 'R', q: 'Q', k: 'K' };
    const colors = { w: 'w', b: 'b' };
    const jobs = [];
    for (const c of ['w', 'b']) {
      for (const t of ['p', 'n', 'b', 'r', 'q', 'k']) {
        const file = `${colors[c]}${typeLetters[t]}.svg`;
        jobs.push(new Promise((resolve) => {
          fetch(`piece/${setName}/${file}`)
            .then((r) => { if (!r.ok) throw new Error('http ' + r.status); return r.text(); })
            .then((svg) => {
              // strip outer <svg ...> ... </svg> to inner markup
              const m = svg.match(/<svg[^>]*>([\s\S]*)<\/svg>\s*$/i);
              const inner = m ? m[1] : svg;
              pieceInnerCache.set(`${setName}:${c}${t}`, inner.trim());
              resolve();
            })
            .catch(() => resolve()) // leave cache empty -> fallback glyph
            ;
        }));
      }
    }
    Promise.all(jobs).then(() => {
      pieceSetStatus.loaded = setName;
      if (typeof done === 'function') done();
      // re-render so the new pieces appear
      if (!state.gameOver) { render(); }
    });
  }

  // ---------- Levels ----------
  const LEVELS = [
    { name: 'Новичок', hint: 'Бот думает мало и часто ошибается.', skill: 2, depth: 1, movetime: 250, random: 0.5 },
    { name: 'Лёгкий', hint: 'Бот иногда ошибается, но держится.', skill: 6, depth: 4, movetime: 400, random: 0.25 },
    { name: 'Средний', hint: 'Бот рассуждает по-настоящему.', skill: 12, depth: 12, movetime: 800, random: 0.1 },
    { name: 'Умный', hint: 'Сильный бот, трудно победить.', skill: 18, depth: 18, movetime: 1200, random: 0.02 },
    { name: 'Груз', hint: 'Очень сильный бот. Требуется терпение.', skill: 20, depth: 24, movetime: 2200, random: 0 },
  ];

  // ---------- State ----------
  const state = {
    board: null, // {board:[], turn, castling, ep}
    fen: START_FEN,
    turn: 'w',
    castling: 'KQkq',
    ep: '-',
    selected: null, // square index
    legalTargets: new Set(),
    lastMove: null, // {from,to}
    playerColor: 'w',
    level: 2,
    gameOver: false,
    thinking: false,
    history: [], // list of {fen, turn, castling, ep} for undo
    moveStack: [], // parsed moves for SAN-ish display
    moveList: [], // {no, white, black}
    moveCount: 0,
    settings: {
      theme: 'dark',
      pieceSet: 'maestro',
      highContrast: false,
      showMoves: true,
      boardSize: '520',
      dark: false,
    },
    thinkTimer: null,
  };

  const boardEl = document.getElementById('board');
  const statusText = document.getElementById('statusText');
  const turnIcon = document.getElementById('turnIcon');
  const evalBadge = document.getElementById('evalBadge');
  const resultBanner = document.getElementById('resultBanner');
  const resultIcon = document.getElementById('resultIcon');
  const resultText = document.getElementById('resultText');
  const resultNewGame = document.getElementById('resultNewGame');
  const noteBar = document.getElementById('noteBar');
  const movesList = document.getElementById('movesList');
  const timerEl = document.getElementById('timer');
  const playerLabel = document.getElementById('playerLabel');
  const playerLabel2 = document.getElementById('playerLabel2');
  const playerDot = document.getElementById('playerDot');
  const levelPill = document.getElementById('levelPill');
  const statEval = document.getElementById('statEval');
  const statThink = document.getElementById('statThink');
  const statMoves = document.getElementById('statMoves');
  const statPieces = document.getElementById('statPieces');

  // ---------- Stockfish worker ----------
  let worker = null;
  let workerReady = false;
  let pendingBest = null; // {resolve}
  let currentInfo = null;
  let thinkStart = 0;
  let uciSet = '';
  let searchSeq = 0; // bump to invalidate stale callbacks
  let workerBroken = false;

  function initWorker() {
    if (worker) return;
    workerBroken = false;
    worker = new Worker('stockfish.js');
    worker.onmessage = onWorkerMessage;
    worker.onerror = (e) => {
      console.error('Stockfish worker error', e);
      recoverWorker();
    };
    worker.postMessage('uci');
  }

  function recoverWorker() {
    // Terminate the broken worker and start a fresh one, then retry pending search if any.
    try { if (worker) worker.terminate(); } catch (_) {}
    worker = null;
    workerReady = false;
    pendingBest = null;
    // recreate asynchronously
    setTimeout(() => {
      initWorker();
      // If there was a pending bot move request we can't easily replay the fen; the caller will reschedule.
    }, 100);
  }

  function onWorkerMessage(e) {
    const line = String(e.data);
    if (line === 'uciok') {
      worker.postMessage('isready');
      return;
    }
    if (line === 'readyok') {
      workerReady = true;
      return;
    }
    if (line.indexOf('info ') === 0) {
      // parse score / pv / depth / nodes / time
      const scoreCp = extractInt(line, 'score cp');
      const scoreMate = extractInt(line, 'score mate');
      const depth = extractInt(line, 'depth');
      const nodes = extractInt(line, 'nodes');
      const timeMs = extractInt(line, 'time');
      const pv = extractPv(line);
      currentInfo = { scoreCp, scoreMate, depth, nodes, timeMs, pv };
      updateEvalBadge(scoreCp, scoreMate);
      return;
    }
    if (line.indexOf('bestmove') === 0) {
      const parts = line.split(/\s+/);
      const best = parts[1];
      const thinkMs = currentInfo ? currentInfo.timeMs : null;
      const info = currentInfo;
      currentInfo = null;
      if (pendingBest) {
        const resolve = pendingBest.resolve;
        pendingBest = null;
        resolve({ best, info, thinkMs });
      }
      return;
    }
  }

  function extractInt(line, key) {
    const idx = line.indexOf(key);
    if (idx === -1) return null;
    const rest = line.slice(idx + key.length).trim();
    const val = parseInt(rest.split(/\s+/)[0], 10);
    return isNaN(val) ? null : val;
  }
  function extractPv(line) {
    const idx = line.indexOf(' pv ');
    if (idx === -1) return null;
    return line.slice(idx + 4).trim().split(/\s+/).slice(0, 1);
  }

  function askBestMove(fen, levelIndex, cb, tries) {
    tries = tries || 0;
    if (!workerReady) {
      if (tries < 60) setTimeout(() => askBestMove(fen, levelIndex, cb, tries + 1), 100);
      else { pendingBest = null; cb(null); }
      return;
    }
    pendingBest = { resolve: cb };
    const cfg = LEVELS[levelIndex] || LEVELS[2];
    const dm = cfg.depth || 12;
    const movetime = cfg.movetime || 800;
    worker.postMessage('position fen ' + fen);
    // Use movetime for soft control; skill level for weakness. For strongest, combine depth cap.
    let opts = 'depth ' + dm + ' movetime ' + movetime;
    if (cfg.skill != null) opts += ' skill ' + cfg.skill;
    worker.postMessage('go ' + opts);
  }

  // ---------- Game setup ----------
  function newGame() {
    hideResult();
    hidePromotion();
    hideNote();
    state.fen = START_FEN;
    const parsed = Engine.parseFen(START_FEN);
    state.board = parsed.board;
    state.turn = parsed.turn;
    state.castling = parsed.castling;
    state.ep = parsed.ep;
    state.selected = null;
    state.legalTargets = new Set();
    state.lastMove = null;
    state.gameOver = false;
    state.thinking = false;
    state.history = [];
    state.moveList = [];
    state.moveCount = 0;
    currentInfo = null;
    hideEvalBadge();
    updatePlayerLabels();
    render();
    renderMoves();
    updateTurnStatus();
    startTimer();

    // If player is black, bot moves first
    if (state.playerColor === 'b') {
      scheduleBotMove();
    }
  }

  function startTimer() {
    clearInterval(state.thinkTimer);
    const t0 = Date.now();
    state.thinkTimer = setInterval(() => {
      timerEl.textContent = fmtTime(Date.now() - t0);
    }, 200);
  }

  function fmtTime(ms) {
    const s = Math.floor(ms / 1000);
    return String(Math.floor(s / 60)).padStart(2, '0') + ':' + String(s % 60).padStart(2, '0');
  }

  function updatePlayerLabels() {
    const isWhite = state.playerColor === 'w';
    const txt = 'Вы · ' + (isWhite ? 'Белые' : 'Чёрные');
    playerLabel.textContent = txt;
    if (playerLabel2) playerLabel2.textContent = txt;
    playerDot.className = 'dot ' + (isWhite ? 'white' : 'black');
    levelPill.textContent = LEVELS[state.level].name;
  }

  // ---------- Move generation helpers (my engine) ----------
  function currentLegal() {
    return Engine.generateLegalMoves(state.board, state.turn, state.castling, state.ep);
  }

  // Smooth move animation: fly a clone of the moving piece from its old square
  // to the new one, then re-render the board.
  function animateMove(move, capturedSquare) {
    // Synchronous: build and animate a clone of the moving piece, then re-render.
    try {
      const fromSquare = boardEl.querySelector('.sq[data-index="' + move.from + '"]');
      const toSquare = boardEl.querySelector('.sq[data-index="' + move.to + '"]');
      const fromEl = fromSquare && fromSquare.querySelector('.piece');
      if (!fromEl || !toSquare) return;

      const pieceRect = fromEl.getBoundingClientRect();
      const toRect = toSquare.getBoundingClientRect();

      const clone = fromEl.cloneNode(true);
      clone.style.position = 'fixed';
      clone.style.left = pieceRect.left + 'px';
      clone.style.top = pieceRect.top + 'px';
      clone.style.width = pieceRect.width + 'px';
      clone.style.height = pieceRect.height + 'px';
      clone.style.margin = '0';
      clone.style.pointerEvents = 'none';
      clone.style.zIndex = '50';
      clone.style.transition = 'none';
      document.body.appendChild(clone);

      const dx = (toRect.left + toRect.width / 2) - (pieceRect.left + pieceRect.width / 2);
      const dy = (toRect.top + toRect.height / 2) - (pieceRect.top + pieceRect.height / 2);

      if (capturedSquare != null && capturedSquare !== move.to) {
        const capEl = boardEl.querySelector('.sq[data-index="' + capturedSquare + '"] .piece');
        if (capEl) {
          capEl.animate(
            [{ opacity: 1 }, { opacity: 0, transform: 'scale(0.7)' }],
            { duration: 180, easing: 'ease-in' }
          ).onfinish = () => capEl.remove();
        }
      }

      if (clone.animate) {
        clone.animate(
          [{ transform: 'translate(0,0) scale(1)' }, { transform: `translate(${dx}px, ${dy}px) scale(1)` }],
          { duration: 200, easing: 'ease-in-out' }
        ).onfinish = () => clone.remove();
      } else {
        setTimeout(() => clone.remove(), 220);
      }
    } catch (e) { /* animation is best-effort */ }
  }

  function doMove(move, pushHistory) {
    const parsed = Engine.parseFen(state.fen);
    if (pushHistory !== false) {
      state.history.push({
        fen: state.fen,
        turn: state.turn,
        castling: state.castling,
        ep: state.ep,
        moveList: state.moveList.slice(),
        moveCount: state.moveCount,
      });
    }
    const nextFen = Engine.fenFromMove(parsed, move);
    const np = Engine.parseFen(nextFen);
    state.fen = nextFen;
    state.board = np.board;
    state.turn = np.turn;
    state.castling = np.castling;
    state.ep = np.ep;
    state.lastMove = { from: move.from, to: move.to };
    state.selected = null;
    state.legalTargets = new Set();

    // update move list
    const san = moveToSan(parsed, move);
    state.moveCount++;
    const no = Math.floor((state.moveCount - 1) / 2) + 1;
    const isWhite = state.moveCount % 2 === 1;
    if (isWhite) {
      state.moveList.push({ no, white: san, black: null });
    } else {
      state.moveList[state.moveList.length - 1].black = san;
    }
    const capturedSq = move.flags.includes('en-passant')
      ? (Math.floor(move.from / 8) * 8 + (move.to % 8))
      : (move.flags.includes('capture') ? move.to : null);
    animateMove(move, capturedSq);
    render();
    renderMoves();
    updateTurnStatus();

    // Check end
    const legal = currentLegal();
    if (legal.length === 0) {
      const inChk = Engine.inCheck(state.board, state.turn);
      endGame(inChk ? 'checkmate' : 'stalemate');
      return;
    }
    // If now bot's turn and player isn't, schedule bot
    if (state.turn !== state.playerColor && !state.gameOver) {
      scheduleBotMove();
    }
  }

  function squareName(i) {
    return 'abcdefgh'[i % 8] + (Math.floor(i / 8) + 1); // index 0=a1, rank = row+1
  }
  function promoTypeOf(move) {
    const fl = move.flags;
    if (fl.includes('capture:promo')) return fl.split(':')[2]; // 'capture:promo:q'
    if (fl.includes('promo:')) return fl.split(':')[1]; // 'promo:q'
    return null;
  }

  function moveToSan(parsedBefore, move) {
    const piece = parsedBefore.board[move.from];
    if (!piece) return '';
    const dest = squareName(move.to);
    const isCapture = move.flags.includes('capture') || move.flags.includes('en-passant');
    const promo = promoTypeOf(move);
    if (piece.type === 'p') {
      let san;
      if (isCapture) san = 'abcdefgh'[move.to % 8] + 'x' + dest;
      else san = dest;
      if (promo) san += '=' + promo.toUpperCase();
      const next = Engine.parseFen(Engine.fenFromMove(parsedBefore, move));
      if (Engine.generateLegalMoves(next.board, next.turn, next.castling, next.ep).length === 0 && Engine.inCheck(next.board, next.turn)) san += '#';
      else if (Engine.inCheck(next.board, next.turn)) san += '+';
      return san;
    }
    const legal = Engine.generateLegalMoves(parsedBefore.board, parsedBefore.turn, parsedBefore.castling, parsedBefore.ep);
    const others = legal.filter(
      (m) =>
        m.from !== move.from &&
        parsedBefore.board[m.from] &&
        parsedBefore.board[m.from].type === piece.type &&
        parsedBefore.board[m.from].color === piece.color &&
        m.to === move.to
    );
    let dis = '';
    if (others.length > 0) {
      const sameFile = others.some((m) => m.from % 8 === move.from % 8);
      const sameRank = others.some((m) => Math.floor(m.from / 8) === Math.floor(move.from / 8));
      if (!sameFile) dis = 'abcdefgh'[move.from % 8];
      else if (!sameRank) dis = String(8 - Math.floor(move.from / 8));
      else dis = squareName(move.from);
    }
    let san = piece.type.toUpperCase() + dis + (isCapture ? 'x' : '') + dest;
    if (move.flags.includes('castle:K')) san = 'O-O';
    else if (move.flags.includes('castle:Q')) san = 'O-O-O';
    const next = Engine.parseFen(Engine.fenFromMove(parsedBefore, move));
    if (Engine.generateLegalMoves(next.board, next.turn, next.castling, next.ep).length === 0 && Engine.inCheck(next.board, next.turn)) san += '#';
    else if (Engine.inCheck(next.board, next.turn)) san += '+';
    return san;
  }

  // ---------- Rendering ----------
  function render() {
    boardEl.innerHTML = '';
    const legal = state.gameOver ? [] : currentLegal();
    const legalByFrom = new Map();
    for (const m of legal) {
      if (!legalByFrom.has(m.from)) legalByFrom.set(m.from, []);
      legalByFrom.get(m.from).push(m);
    }
    const isPlayerTurn = !state.gameOver && state.turn === state.playerColor && !state.thinking;
    // Board orientation: the player's pieces always at the bottom.
    // playerColor 'w' -> white at bottom (standard). 'b' -> flip board (black at bottom).
    const flip = state.playerColor === 'b';

    for (let vr = 0; vr < 8; vr++) {
      for (let vf = 0; vf < 8; vf++) {
        const sq = document.createElement('div');
        // map visual position -> board index (0 = a1)
        const bi = flip ? (vr * 8 + (7 - vf)) : ((7 - vr) * 8 + vf);
        const file = bi % 8;
        const rank = Math.floor(bi / 8) + 1;
        // square color based on visual coords so it stays consistent
        const isDark = (vf + vr) % 2 === 1;
        sq.className = 'sq ' + (isDark ? 'dark' : 'light');
        sq.dataset.index = bi;
        sq.dataset.file = file;
        sq.dataset.rank = rank;

        if (state.lastMove && (state.lastMove.from === bi || state.lastMove.to === bi)) {
          sq.classList.add('last-move');
        }
        if (state.selected === bi) sq.classList.add('selected');

        const p = state.board[bi];
        if (p) {
          const piece = pieceEl(p.type, p.color);
          sq.appendChild(piece);
        }

        if (isPlayerTurn && state.selected !== null && state.selected !== bi) {
          const moves = legalByFrom.get(state.selected) || [];
          const has = moves.some((m) => m.to === bi);
          if (has) {
            sq.classList.add(moves.some((m) => m.to === bi && (m.flags.includes('capture') || m.flags.includes('en-passant'))) ? 'legal-move capture' : 'legal-move');
          }
        }

        // check highlight on king in check
        if (p && p.type === 'k' && Engine.inCheck(state.board, state.turn) && p.color === state.turn) {
          sq.classList.add('check');
        }

        sq.addEventListener('click', () => onSquareClick(bi));
        boardEl.appendChild(sq);
      }
    }
    updateStats();
  }

  function onSquareClick(i) {
    if (state.gameOver || state.thinking) return;
    if (state.turn !== state.playerColor) return;
    const piece = state.board[i];
    if (state.selected === null) {
      if (piece && piece.color === state.playerColor) {
        state.selected = i;
        state.legalTargets = new Set(currentLegal().filter((m) => m.from === i).map((m) => m.to));
        render();
      }
      return;
    }
    if (state.selected === i) {
      state.selected = null;
      render();
      return;
    }
    const moves = currentLegal().filter((m) => m.from === state.selected && m.to === i);
    if (moves.length > 0) {
      // if promotion, open dialog; else move
      const promoMoves = moves.filter((m) => m.flags.includes('promo') || m.flags.includes('capture:promo'));
      if (promoMoves.length > 0) {
        openPromotion(moves, i);
      } else {
        doMove(moves[0]);
      }
    } else {
      // select another own piece or deselect
      if (piece && piece.color === state.playerColor) {
        state.selected = i;
        render();
      } else {
        state.selected = null;
        render();
      }
    }
  }

  // ---------- Promotion ----------
  let pendingPromo = null;
  const promoBar = document.getElementById('promoBar');
  function openPromotion(moves, to) {
    if (state.gameOver) return;
    pendingPromo = { moves, to };
    const choicesEl = document.getElementById('promoChoices');
    choicesEl.innerHTML = '';
    const types = ['q', 'r', 'b', 'n'];
    const color = state.turn; // side promoting
    for (const t of types) {
      const btn = document.createElement('button');
      btn.className = 'promo-choice';
      const found = moves.find((m) => promoTypeOf(m) === t);
      btn.dataset.type = t;
      btn.innerHTML = pieceEl(t, color).outerHTML;
      btn.title = t.toUpperCase();
      btn.setAttribute('aria-label', 'Выбрать ' + t.toUpperCase());
      btn.addEventListener('click', () => {
        closePromotion();
        if (found) doMove(found);
      });
      choicesEl.appendChild(btn);
    }
    promoBar.hidden = false;
  }
  function closePromotion() {
    promoBar.hidden = true;
    pendingPromo = null;
  }
  function hidePromotion() { closePromotion(); }

  // ---------- Bot ----------
  function scheduleBotMove() {
    if (state.gameOver) return;
    if (state.turn === state.playerColor) return;
    state.thinking = true;
    updateTurnStatus();
    render();
    statThink.textContent = 'думает…';
    const fen = state.fen;
    const level = state.level;
    askBestMove(fen, level, (res) => {
      if (state.gameOver) { state.thinking = false; render(); return; }
      state.thinking = false;
      if (!res || !res.best || res.best === '(none)') {
        updateTurnStatus();
        render();
        return;
      }
      const from = algebraicToIndex(res.best.slice(0, 2));
      const to = algebraicToIndex(res.best.slice(2, 4));
      const promoChar = res.best.length > 4 ? res.best[4].toLowerCase() : null;
      const allMoves = currentLegal().filter((m) => m.from === from && m.to === to);
      let move = allMoves.find((m) => promoTypeOf(m) === promoChar);
      if (!move) move = allMoves[0];
      if (move) {
        // show think time
        if (res.thinkMs != null) statThink.textContent = fmtTime(res.thinkMs) + ' · depth ' + (res.info ? res.info.depth : '-');
        doMove(move);
      } else {
        updateTurnStatus();
        render();
      }
    });
  }

  function algebraicToIndex(sq) {
    const f = 'abcdefgh'.indexOf(sq[0]);
    const r = parseInt(sq[1], 10) - 1; // rank 1 -> row 0
    return r * 8 + f; // a1 = 0
  }

  // ---------- Status / eval ----------
  function updateTurnStatus() {
    const over = state.gameOver;
    if (over) {
      statusText.textContent = 'Игра окончена';
      turnIcon.textContent = '🏁';
      return;
    }
    const isPlayer = state.turn === state.playerColor;
    statusText.textContent = isPlayer ? 'Ваш ход' : 'Бот думает…';
    turnIcon.textContent = state.turn === 'w' ? '♙' : '♚';
    // if bot thinking show dots
    if (state.thinking && !isPlayer) statusText.textContent = 'Бот думает…';
  }

  function updateEvalBadge(scoreCp, scoreMate) {
    if (scoreCp == null && scoreMate == null) { hideEvalBadge(); return; }
    evalBadge.hidden = false;
    let txt;
    if (scoreMate != null) {
      txt = scoreMate > 0 ? 'M+' + Math.abs(scoreMate) : 'M-' + Math.abs(scoreMate);
    } else if (scoreCp != null) {
      const cp = scoreCp / 100;
      txt = (cp >= 0 ? '+' : '') + cp.toFixed(2) + ' ♙';
    }
    evalBadge.textContent = 'оценка: ' + txt;
  }
  function hideEvalBadge() { evalBadge.hidden = true; }

  // ---------- Move list ----------
  function renderMoves() {
    if (state.moveList.length === 0) {
      movesList.innerHTML = '<div class="empty">Здесь появится партия.</div>';
      return;
    }
    let html = '';
    for (const mv of state.moveList) {
      html += '<div class="num">' + mv.no + '.</div>';
      html += '<div><span class="mv' + (mv.white === lastSan() ? ' last' : '') + '">' + (mv.white || '') + '</span></div>';
      html += '<div></div>';
      html += '<div><span class="mv' + (mv.black === lastSan() ? ' last' : '') + '">' + (mv.black || '') + '</span></div>';
    }
    movesList.innerHTML = html;
    movesList.scrollTop = movesList.scrollHeight;
  }
  function lastSan() {
    const last = state.moveList[state.moveList.length - 1];
    if (!last) return null;
    return state.moveCount % 2 === 1 ? last.white : last.black;
  }

  // ---------- End / undo / resign ----------
  function showResult(icon, text) {
    resultIcon.textContent = icon;
    resultText.textContent = text;
    resultBanner.hidden = false;
  }
  function hideResult() { resultBanner.hidden = true; }

  function endGame(reason) {
    state.gameOver = true;
    state.thinking = false;
    closePromotion();
    render();
    updateTurnStatus();
    if (reason === 'checkmate') {
      const playerMated = state.turn === state.playerColor;
      if (playerMated) showResult('😔', 'Мат: бот ставит мат. Ой.');
      else showResult('🏆', 'Мат! Вы поставили мат боту.');
    } else if (reason === 'stalemate') {
      showResult('🤝', 'Пат — ничья.');
    } else {
      showResult('🤝', 'Ничья. Игра закончена.');
    }
    updateStats();
  }

  function updateStats() {
    if (statMoves) statMoves.textContent = String(state.moveCount);
    if (statPieces) {
      let n = 0;
      for (const p of state.board) if (p) n++;
      statPieces.textContent = String(n);
    }
  }

  function resign() {
    if (state.gameOver) return;
    state.gameOver = true;
    state.thinking = false;
    closePromotion();
    showResult('🏳️', 'Вы сдались. Победа бота.');
  }

  function undo() {
    if (state.thinking) return;
    closePromotion();
    if (state.history.length === 0) { showNote('Нет ходов для отмены'); return; }
    // pop until it's the player's turn again (undo bot move + player move)
    let entry = state.history.pop();
    // If the popped entry leads to bot turn, pop one more (the player's move) to return to player turn
    let np = Engine.parseFen(entry.fen);
    // We want to return to a state where it's the player's turn and before bot's reply if possible.
    // Simpler: revert to the last stored state where it's player's turn.
    while (state.history.length > 0 && np.turn !== state.playerColor) {
      entry = state.history.pop();
      np = Engine.parseFen(entry.fen);
    }
    // If still not player turn (e.g., player is black and bot moved first), allow it.
    restoreState(entry);
    showNote('Ход отменён');
  }

  function restoreState(entry) {
    state.fen = entry.fen;
    const np = Engine.parseFen(entry.fen);
    state.board = np.board;
    state.turn = np.turn;
    state.castling = np.castling;
    state.ep = np.ep;
    state.lastMove = null;
    state.selected = null;
    state.legalTargets = new Set();
    state.gameOver = false;
    state.moveList = entry.moveList.slice();
    state.moveCount = entry.moveCount;
    hideResult();
    render();
    renderMoves();
    updateTurnStatus();
    hideEvalBadge();
    if (np.turn !== state.playerColor && !state.gameOver) scheduleBotMove();
  }

  // ---------- Settings / UI wiring ----------
  function showNote(msg) {
    noteBar.textContent = msg;
    noteBar.hidden = false;
    clearTimeout(showNote._t);
    showNote._t = setTimeout(() => { noteBar.hidden = true; }, 2400);
  }
  function hideNote() { noteBar.hidden = true; }

  function applySettings(s) {
    state.settings = Object.assign({}, state.settings, s);
    document.documentElement.setAttribute('data-theme', state.settings.theme);
    document.body.classList.toggle('dark', !!state.settings.dark);
    document.body.classList.toggle('high-contrast', !!state.settings.highContrast);
  }

  function populatePieceSets() {
    const sel = document.getElementById('pieceSetSelect');
    if (!sel) return;
    sel.innerHTML = '';
    for (const name of PIECE_SET_NAMES) {
      const opt = document.createElement('option');
      opt.value = name;
      opt.textContent = name;
      sel.appendChild(opt);
    }
    sel.value = state.settings.pieceSet || 'maestro';
  }

  const settingsCard = document.getElementById('settingsCard');

  function openSettings() {
    // Non-blocking: just bring the inline settings panel into view.
    if (settingsCard) settingsCard.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }
  function closeSettings() { /* no modal */ }

  // Apply a single settings field live from the side panel
  function applySideSettings() {
    const theme = (document.getElementById('themeSelect2') || document.getElementById('themeSelect')).value;
    applySettings({ theme: theme, dark: document.getElementById('setDark') ? document.getElementById('setDark').checked : true, showMoves: document.getElementById('showMoves').checked, highContrast: document.getElementById('highContrast').checked });
    const startTheme = document.getElementById('themeSelect');
    if (startTheme) startTheme.value = theme;
  }

  function setColorAndLevel(color, level) {
    state.playerColor = color === 'black' ? 'b' : 'w';
    state.level = level;
    syncSegmented();
    updatePlayerLabels();
  }

  function syncSegmented() {
    document.querySelectorAll('#colorSegmented .seg').forEach((b) => b.classList.toggle('active', b.dataset.color === (state.playerColor === 'b' ? 'black' : 'white')));
    document.querySelectorAll('#levelSegmented .seg').forEach((b) => b.classList.toggle('active', parseInt(b.dataset.level, 10) === state.level));
    document.querySelectorAll('#levelGrid .level-card').forEach((b) => b.classList.toggle('active', parseInt(b.dataset.level, 10) === state.level));
  }

  function showScreen(name) {
    const start = document.getElementById('startScreen');
    const game = document.getElementById('gameScreen');
    if (name === 'start') {
      start.hidden = false;
      game.hidden = true;
      document.body.style.overflow = 'auto';
    } else {
      start.hidden = true;
      game.hidden = false;
      document.body.style.overflow = 'hidden';
      // make board fill nicely
      requestAnimationFrame(() => { /* board is CSS sized to vmin */ });
    }
  }

  function startGame() {
    try {
      state.settings.pieceSet = document.getElementById('pieceSetSelect').value || 'maestro';
      state.settings.theme = document.getElementById('themeSelect').value;
      state.playerColor = document.querySelector('#colorSegmented .seg.active')?.dataset.color === 'black' ? 'b' : 'w';
      const active = document.querySelector('#levelGrid .level-card.active');
      if (active) state.level = parseInt(active.dataset.level, 10);
      applySettings(state.settings);
      loadPieceSet(state.settings.pieceSet);
      newGame();
      showScreen('game');
    } catch (e) {
      console.error('startGame error', e);
      // still try to show the game
      showScreen('game');
      showNote('Ошибка запуска: ' + e.message);
    }
  }

  // ---------- Init ----------
  function init() {
    // Wire the most critical controls FIRST so the app responds even if
    // later setup (piece loading etc.) hits an issue.
    const on = (id, fn) => { const el = document.getElementById(id); if (el) el.addEventListener('click', fn); };
    on('playBtn', startGame);
    on('backBtn', () => showScreen('start'));
    on('newGameBtn', newGame);
    on('undoBtn', undo);
    on('resignBtn', resign);
    on('resultNewGame', newGame);
    on('settingsBtn', openSettings);

    try {
      applySettings(state.settings);
      newGame();
      initWorker();
      populatePieceSets();
      const psel = document.getElementById('pieceSetSelect');
      if (psel) { psel.value = state.settings.pieceSet || 'maestro'; psel.addEventListener('change', (e) => { state.settings.pieceSet = e.target.value; loadPieceSet(e.target.value); }); }

      // start screen level cards
      document.querySelectorAll('#levelGrid .level-card').forEach((b) =>
        b.addEventListener('click', () => {
          document.querySelectorAll('#levelGrid .level-card').forEach((x) => x.classList.remove('active'));
          b.classList.add('active');
          state.level = parseInt(b.dataset.level, 10);
        })
      );
      document.querySelectorAll('#colorSegmented .seg').forEach((b) =>
        b.addEventListener('click', () => setColorAndLevel(b.dataset.color, state.level))
      );

      // settings (game side panel)
      const themeSel = document.getElementById('themeSelect2') || document.getElementById('themeSelect');
      if (themeSel) themeSel.addEventListener('change', applySideSettings);
      const darkChk = document.getElementById('setDark');
      if (darkChk) darkChk.addEventListener('change', applySideSettings);
      const hc = document.getElementById('highContrast'); if (hc) hc.addEventListener('change', applySideSettings);
      const sm = document.getElementById('showMoves'); if (sm) sm.addEventListener('change', applySideSettings);

      // keyboard
      document.addEventListener('keydown', (e) => {
        if (e.key === 'Escape') { closePromotion(); }
        if (e.key.toLowerCase() === 'u' && !e.ctrlKey && !e.metaKey) undo();
      });

      // sync UI with settings
      syncSegmented();
      const themeInit = document.getElementById('themeSelect2') || document.getElementById('themeSelect');
      if (themeInit) themeInit.value = state.settings.theme;
      const sm2 = document.getElementById('showMoves'); if (sm2) sm2.checked = !!state.settings.showMoves;
      const hc2 = document.getElementById('highContrast'); if (hc2) hc2.checked = !!state.settings.highContrast;
      if (darkChk) darkChk.checked = !!state.settings.dark;

      showScreen('start');
      loadPieceSet(state.settings.pieceSet || 'maestro');
    } catch (e) {
      console.error('init setup error', e);
      showScreen('start');
    }
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();