import { MarketQuote } from '../models/MarketQuote';
import { INITIAL_TICKER_CONFIG } from '../config/constants';

export class MarketDaemon {
  private static intervalId: NodeJS.Timeout | null = null;
  private static readonly TICKERS = INITIAL_TICKER_CONFIG;

  /**
   * Seed starting quotes in DB if not already provisioned
   */
  public static async initializeQuotes(): Promise<void> {
    try {
      for (const t of this.TICKERS) {
        const exists = await MarketQuote.findOne({ symbol: t.symbol });
        if (!exists) {
          await MarketQuote.create({
            symbol: t.symbol,
            price: t.base,
            change_percent: 0,
            prev_close: t.base,
            last_updated: new Date()
          });
          console.log(`[MARKET-DAEMON] Seeded initial mock market quote for: ${t.symbol} @ $${t.base}`);
        }
      }
    } catch (err) {
      console.error('[MARKET-DAEMON] Seeding quotes failed:', err);
    }
  }

  /**
   * Starts the mathematical Brownian Motion fluctuation loop running every 5 seconds
   */
  public static startFluctuationLoop(intervalMs = 5000): void {
    if (this.intervalId) {
      console.warn('[MARKET-DAEMON] Fluctuation loop is already active.');
      return;
    }

    console.log(`[MARKET-DAEMON] Launching live stock price fluctuation daemon (ticks every ${intervalMs / 1000}s)...`);
    
    this.intervalId = setInterval(async () => {
      try {
        const quotes = await MarketQuote.find({});
        
        for (const quote of quotes) {
          const config = this.TICKERS.find(t => t.symbol === quote.symbol);
          const volatility = config ? config.volatility : 0.001;
          
          // Geometric Brownian Motion Random Walk
          // d = minor drift factor, Math.random() - 0.5 = random directional shift
          const drift = 0.00005;
          const randomWalk = (Math.random() - 0.5) * 2; // Range -1 to 1
          const multiplier = 1 + (drift + (volatility * randomWalk));
          
          let newPrice = quote.price * multiplier;
          
          // Keep prices within safe, realistic boundaries
          if (newPrice < 1.00) newPrice = 1.00;
          
          // Calculate active percentage shift compared to previous close
          const changePercent = ((newPrice - quote.prev_close) / quote.prev_close) * 100;
          
          quote.price = parseFloat(newPrice.toFixed(2));
          quote.change_percent = parseFloat(changePercent.toFixed(4));
          quote.last_updated = new Date();
          
          await quote.save();
        }
      } catch (err) {
        console.error('[MARKET-DAEMON] Fluctuation cycle failed:', err);
      }
    }, intervalMs);
  }

  /**
   * Stop the daemon interval loop safely
   */
  public static stopFluctuationLoop(): void {
    if (this.intervalId) {
      clearInterval(this.intervalId);
      this.intervalId = null;
      console.log('[MARKET-DAEMON] Fluctuation loop terminated.');
    }
  }

  /**
   * Fast getter for ticker price with static defaults fallback
   */
  public static async getCurrentPrice(symbol: string): Promise<number> {
    const cleanSym = symbol.toUpperCase().trim();
    try {
      const quote = await MarketQuote.findOne({ symbol: cleanSym });
      if (quote) {
        return quote.price;
      }
    } catch {
      console.error(`[MARKET-DAEMON] Failed to fetch price for ${cleanSym}, falling back to default.`);
    }

    // Static fallback config map
    const defaultPrices: Record<string, number> = {
      TSLA: 175.50,
      AAPL: 189.20,
      NVDA: 920.10,
      SPY: 510.40,
      MSFT: 415.80,
      BTC: 65000.00
    };
    return defaultPrices[cleanSym] || 150.00;
  }
}
