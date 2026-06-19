---
slug: intro-options
title: Introduction to Options Trading
module: options
level: advanced
order: 1
topics:
  - options
  - calls
  - puts
  - hedging
xp_reward: 50
estimated_minutes: 9
version: '1.0'
language: en
sources:
  primary: Options as a Strategic Investment - Lawrence G. McMillan
  secondary: Option Volatility and Pricing - Sheldon Natenberg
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

What if you could control 100 shares of an expensive stock for a fraction of its actual price? Welcome to options contracts. Unlike buying shares outright, options give you the right - but not the obligation - to buy or sell a stock at a set price.

## KEY CONCEPT 1: Calls vs Puts

A call option gives the buyer the right to purchase a stock at a specified price (strike price) within a set time frame. A put option gives the buyer the right to sell a stock at the strike price.

Mr. Finley: "Think of a call option as a coupon to buy something later, and a put option as an insurance policy that guarantees you can sell something at a fixed price."

## KEY CONCEPT 2: Option Premiums and Expiration

The price you pay for an option is called the premium. This price is driven by intrinsic value (how deep in-the-money it is) and extrinsic value (time left until expiration and market volatility).

## DID YOU KNOW

The first recorded options trader in history was the ancient Greek philosopher Thales of Miletus, who bought calls on olive presses ahead of a bumper harvest to secure his wealth.

## KEY TAKEAWAY

Options are highly versatile derivative instruments that can be used for leverage, income generation, or protecting portfolios against downside market risks.
