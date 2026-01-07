
const RANK_VALUES = {
  '2': 2, '3': 3, '4': 4, '5': 5, '6': 6, '7': 7, '8': 8, '9': 9,
  'T': 10, 'J': 11, 'Q': 12, 'K': 13, 'A': 14
};

function getCardValue(card) {
  return RANK_VALUES[card.rank];
}

export function evaluateHand(holeCards, communityCards) {
  if (!holeCards || !communityCards) return null;
  const allCards = [...holeCards, ...communityCards];
  if (allCards.length < 5) return null; // Need at least 5 cards to make a hand? Actually can eval partial? No, standard poker is 5.
  // But wait, if I have 2 hole and 0 community, I have "High Card" or "Pair". 
  // The server logic 'getCombinations(allCards, 5)' assumes 5 cards. 
  // If we have fewer than 5 cards (e.g. pre-flop), we just evaluate what we have? 
  // Usually pre-flop you just have "Pair of Aces" or "Ace High".
  // Let's adjust logic to handle < 5 cards if needed, or just wait for flop?
  // User asked: "Always show what the current highest pair is". 
  // Pre-flop: "Pair of Kings". Flop: "Three of a Kind".
  
  // If < 5 cards, we can just score the current set.
  if (allCards.length < 5) {
      // Just score the set we have
      return scoreHand(allCards);
  }

  const combinations = getCombinations(allCards, 5);
  let bestHand = null;

  for (const hand of combinations) {
    const score = scoreHand(hand);
    if (!bestHand || compareHands(score, bestHand) > 0) {
      bestHand = score;
    }
  }
  return bestHand;
}

function getCombinations(array, k) {
  if (k === 0) return [[]];
  if (array.length === 0) return [];
  const head = array[0];
  const tail = array.slice(1);
  const withHead = getCombinations(tail, k - 1).map(c => [head, ...c]);
  const withoutHead = getCombinations(tail, k);
  return [...withHead, ...withoutHead];
}

function scoreHand(cards) {
  // Sort cards by value descending
  // Clone to avoid mutating original if needed, though 'cards' here is from comb
  const sortedCards = [...cards].sort((a, b) => getCardValue(b) - getCardValue(a));
  
  const isFlush = sortedCards.length >= 5 && sortedCards.every(c => c.suit === sortedCards[0].suit);
  
  // Straight check
  const uniqueRanks = [...new Set(sortedCards.map(c => getCardValue(c)))];
  let isStraight = false;
  let straightHighRank = 0;
  
  // Simple straight check for 5 cards (since we send 5 cards in mostly)
  // If we are evaluating < 5 cards, straight/flush is impossible (mostly, unless 3-card poker etc, but let's assume standard)
  
  if (uniqueRanks.length >= 5) {
      // Check for sequential
      for(let i=0; i <= uniqueRanks.length - 5; i++) {
          const slice = uniqueRanks.slice(i, i+5);
          if (slice[0] - slice[4] === 4) {
              isStraight = true;
              straightHighRank = slice[0];
              break;
          }
      }
      // Wheel (A, 5, 4, 3, 2) -> Ranks: 14, 5, 4, 3, 2
      if (!isStraight && uniqueRanks.includes(14) && uniqueRanks.includes(5) && uniqueRanks.includes(4) && uniqueRanks.includes(3) && uniqueRanks.includes(2)) {
          isStraight = true;
          straightHighRank = 5; 
          // Move A to end logic handled visually, but for scoring:
      }
  }

  const rankCounts = {};
  for (const c of sortedCards) {
    const r = getCardValue(c);
    rankCounts[r] = (rankCounts[r] || 0) + 1;
  }
  
  const counts = Object.values(rankCounts);
  const isQuads = counts.includes(4);
  const isTrips = counts.includes(3);
  const pairs = counts.filter(c => c === 2).length;
  
  let type = 0; // High Card
  let typeName = 'High Card';

  if (isStraight && isFlush) {
    type = 8;
    typeName = 'Straight Flush'; // Logic for Royal can be added
    if (straightHighRank === 14) typeName = 'Royal Flush';
  } else if (isQuads) {
    type = 7;
    typeName = 'Four of a Kind';
  } else if (isTrips && pairs >= 1) { // Logic for full house with > 5 cards? 
    // If input is exactly 5 cards, this works. 
    type = 6;
    typeName = 'Full House';
  } else if (isFlush) {
    type = 5;
    typeName = 'Flush';
  } else if (isStraight) {
    type = 4;
    typeName = 'Straight';
  } else if (isTrips) {
    type = 3;
    typeName = 'Three of a Kind';
  } else if (pairs >= 2) {
    type = 2;
    typeName = 'Two Pair';
  } else if (pairs === 1) {
    type = 1;
    typeName = 'Pair';
  }

  // Value array construction (simplified for display purposes)
  return { type, typeName, originalCards: cards };
}

function compareHands(handA, handB) {
  return handA.type - handB.type; // Simplified comparison for just finding best
}
