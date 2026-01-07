class Card {
  constructor(suit, rank) {
    this.suit = suit;
    this.rank = rank;
  }

  toString() {
    return `${this.rank}${this.suit}`;
  }
}

class Deck {
  constructor() {
    this.cards = [];
    this.reset();
  }

  reset() {
    this.cards = [];
    const suits = ['H', 'D', 'C', 'S']; // Hearts, Diamonds, Clubs, Spades
    const ranks = ['2', '3', '4', '5', '6', '7', '8', '9', 'T', 'J', 'Q', 'K', 'A']; // Ten, Jack, Queen, King, Ace

    for (const suit of suits) {
      for (const rank of ranks) {
        this.cards.push(new Card(suit, rank));
      }
    }
  }

  shuffle() {
    for (let i = this.cards.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [this.cards[i], this.cards[j]] = [this.cards[j], this.cards[i]]; // Swap
    }
  }

  deal(numCards) {
    if (this.cards.length < numCards) {
      throw new Error('Not enough cards in the deck to deal.');
    }
    return this.cards.splice(0, numCards);
  }
}

// --- Hand Evaluator ---

const RANK_VALUES = {
  '2': 2, '3': 3, '4': 4, '5': 5, '6': 6, '7': 7, '8': 8, '9': 9,
  'T': 10, 'J': 11, 'Q': 12, 'K': 13, 'A': 14
};

function getCardValue(card) {
  return RANK_VALUES[card.rank];
}

function evaluateHand(holeCards, communityCards) {
  const allCards = [...holeCards, ...communityCards];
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
  cards.sort((a, b) => getCardValue(b) - getCardValue(a));
  
  const isFlush = cards.every(c => c.suit === cards[0].suit);
  const ranks = cards.map(c => getCardValue(c));
  
  let isStraight = true;
  for (let i = 0; i < 4; i++) {
    if (ranks[i] - ranks[i+1] !== 1) {
      isStraight = false;
      break;
    }
  }
  // Wheel straight check (A-2-3-4-5)
  if (!isStraight && ranks[0] === 14 && ranks[1] === 5 && ranks[2] === 4 && ranks[3] === 3 && ranks[4] === 2) {
    isStraight = true;
    ranks.push(ranks.shift()); // Move Ace to end for tie-breaking/value logic if needed, strictly Ace counts as low here
    // But for comparison, a 5-high straight is simpler to handle if we just denote it differently or keep standard kickers.
    // For simplicity, let's treat 5-high straight as separate logic or just fix rank values for it.
    // Actually, A-5 straight is lower than 6-high.
    // Let's set the effective ranks for comparison: 5, 4, 3, 2, 1
    ranks[0] = 5; ranks[1] = 4; ranks[2] = 3; ranks[3] = 2; ranks[4] = 1; 
  }

  const rankCounts = {};
  for (const r of ranks) {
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
    typeName = ranks[0] === 14 ? 'Royal Flush' : 'Straight Flush';
  } else if (isQuads) {
    type = 7;
    typeName = 'Four of a Kind';
  } else if (isTrips && pairs >= 1) {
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
  } else if (pairs === 2) {
    type = 2;
    typeName = 'Two Pair';
  } else if (pairs === 1) {
    type = 1;
    typeName = 'Pair';
  }

  // To break ties, we need kickers.
  // For Quads: Quad rank, then kicker.
  // For Full House: Trip rank, then Pair rank.
  // etc.
  // We can construct a 'scoreValue' array based on hand type.
  
  let valueArray = [];
  
  if (type === 7) { // Quads
    const quadRank = parseInt(Object.keys(rankCounts).find(key => rankCounts[key] === 4));
    const kicker = parseInt(Object.keys(rankCounts).find(key => rankCounts[key] === 1));
    valueArray = [quadRank, kicker];
  } else if (type === 6) { // Full House
    const tripRank = parseInt(Object.keys(rankCounts).find(key => rankCounts[key] === 3));
    const pairRank = parseInt(Object.keys(rankCounts).find(key => rankCounts[key] >= 2 && key != tripRank));
    valueArray = [tripRank, pairRank];
  } else if (type === 3) { // Trips
    const tripRank = parseInt(Object.keys(rankCounts).find(key => rankCounts[key] === 3));
    const kickers = ranks.filter(r => r !== tripRank);
    valueArray = [tripRank, ...kickers];
  } else if (type === 2) { // Two Pair
    const pairRanks = Object.keys(rankCounts).filter(key => rankCounts[key] === 2).map(Number).sort((a,b) => b-a);
    const kicker = ranks.find(r => !pairRanks.includes(r));
    valueArray = [...pairRanks, kicker];
  } else if (type === 1) { // Pair
    const pairRank = parseInt(Object.keys(rankCounts).find(key => rankCounts[key] === 2));
    const kickers = ranks.filter(r => r !== pairRank);
    valueArray = [pairRank, ...kickers];
  } else {
    // Flush, Straight, Straight Flush, High Card -> just ranks matter
    valueArray = [...ranks];
  }

  return { type, typeName, valueArray, originalCards: cards };
}

function compareHands(handA, handB) {
  if (handA.type !== handB.type) {
    return handA.type - handB.type;
  }
  for (let i = 0; i < handA.valueArray.length; i++) {
    if (handA.valueArray[i] !== handB.valueArray[i]) {
      return handA.valueArray[i] - handB.valueArray[i];
    }
  }
  return 0;
}

module.exports = { Card, Deck, evaluateHand, compareHands };
