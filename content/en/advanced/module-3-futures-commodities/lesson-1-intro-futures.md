---
slug: intro-futures
title: Introduction to Futures and Commodities
module: futures-commodities
level: advanced
order: 1
topics:
  - futures
  - commodities
  - hedging
  - leverage
xp_reward: 50
estimated_minutes: 8
version: '1.0'
language: en
sources:
  primary: 'Options, Futures, and Other Derivatives - John C. Hull'
  secondary: Hot Commodities - Jim Rogers
quiz:
  - id: q3
    question: >-
      Which of the following best describes the primary purpose of hedging in
      commodities markets?
    options:
      - >-
        To reduce or offset potential losses from adverse price movements in the
        underlying commodity
      - To guarantee profits regardless of market conditions
      - To eliminate all market risk permanently
      - To increase leverage and amplify returns
    correct_index: 0
    explanation: >-
      Correct! Hedging is a risk management tool designed to offset potential
      losses from unfavorable price movements. A producer might sell futures to
      protect against price declines, while a consumer might buy futures to
      protect against price increases. Hedging doesn't eliminate risk
      entirely-it transfers or reduces it. It's not a profit-generation
      strategy.
  - id: q4
    question: What is basis risk in the context of commodity hedging?
    options:
      - >-
        The risk that the futures contract price and the spot price of the
        actual commodity won't move in perfect correlation
      - The risk of losing your initial margin deposit
      - The risk that the exchange will change contract specifications
      - The risk that you'll be forced to take physical delivery
    correct_index: 0
    explanation: >-
      Well done! Basis risk is the residual risk that remains even after hedging
      because the futures contract and the actual commodity position may not
      move in perfect lockstep. For example, a farmer hedging corn might use
      CBOT corn futures, but their local cash price might not track the futures
      price exactly. Understanding basis risk is essential for evaluating hedge
      effectiveness.
  - id: q7
    question: >-
      Which statement accurately describes the relationship between a producer's
      hedge and a consumer's hedge in commodities?
    options:
      - >-
        A producer typically sells futures to protect against price declines,
        while a consumer typically buys futures to protect against price
        increases
      - Both producers and consumers always buy futures contracts
      - >-
        Producers and consumers use identical hedging strategies regardless of
        their market position
      - >-
        Only producers can hedge; consumers cannot participate in futures
        markets
    correct_index: 0
    explanation: >-
      Perfect! This is a fundamental concept in hedging. A commodity producer
      (like a farmer or oil company) wants to protect against falling prices, so
      they sell futures. A commodity consumer (like a food manufacturer or
      airline) wants to protect against rising prices, so they buy futures.
      These opposite positions create natural counterparties in the market and
      demonstrate how hedging serves different market participants.
  - id: q9
    question: What is a 'cross-hedge' in commodity hedging?
    options:
      - >-
        Using a futures contract for a different but related commodity to hedge
        exposure to the original commodity
      - Hedging by simultaneously buying and selling the same futures contract
      - Using multiple futures contracts for the exact same commodity
      - Hedging only the portion of inventory that will be sold immediately
    correct_index: 0
    explanation: >-
      Correct! A cross-hedge uses a related but different commodity futures
      contract when a perfect hedge isn't available. For example, an airline
      might hedge jet fuel exposure using crude oil futures if jet fuel futures
      lack sufficient liquidity. Cross-hedges introduce basis risk because the
      two commodities may not move in perfect correlation, but they're often
      necessary when ideal hedging instruments aren't available.
---

## HOOK

How do commercial airlines lock in fuel prices months in advance to avoid spikes? They use futures contracts. Futures allow market participants to buy or sell physical assets or financial instruments at a predetermined price on a specified future date.

## KEY CONCEPT 1: What is a Futures Contract?

Unlike options, futures contracts represent a binding obligation. The buyer must purchase, and the seller must sell, the underlying asset at the agreed price when the contract expires.

Mr. Finley: "Futures are two-sided commitments. They are used by producers to hedge risk and by speculators seeking leverage on commodity price swings."

## KEY CONCEPT 2: Contango vs Backwardation

In commodity markets, when the futures price is higher than the spot price, the market is in contango. When the futures price is lower than the spot price, it is in backwardation.

## DID YOU KNOW

The Chicago Board of Trade (CBOT) was established in 1848 to standardize exchange-traded futures contracts for agricultural commodities like corn and wheat.

## KEY TAKEAWAY

Futures contracts are heavily leveraged, standardized exchange agreements used for price discovery, hedging commercial risk, and speculation.
