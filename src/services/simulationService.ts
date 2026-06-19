export interface CompoundInterestResult {
  finalBalance: number;
  totalInterestEarned: number;
  timeline: Array<{
    year: number;
    balance: number;
    interestEarned: number;
  }>;
}

export interface AmortizationResult {
  monthlyPayment: number;
  totalInterestPaid: number;
  totalCost: number;
  schedule: Array<{
    month: number;
    payment: number;
    principalPaid: number;
    interestPaid: number;
    remainingBalance: number;
  }>;
}

export class SimulationService {
  /**
   * Deterministic Compound Interest Simulation
   * A = P(1 + r/n)^(nt)
   *
   * @param principal Initial Principal ($)
   * @param rate Annual interest rate (e.g. 0.07 for 7%)
   * @param frequency Compounds per year (1 for annually, 12 for monthly)
   * @param years Duration (in years)
   */
  public static simulateCompoundInterest(
    principal: number,
    rate: number,
    frequency: number,
    years: number
  ): CompoundInterestResult {
    const timeline: Array<{ year: number; balance: number; interestEarned: number }> = [];
    let currentBalance = principal;
    let accumulatedInterest = 0;

    for (let year = 1; year <= years; year++) {
      const yearStartBalance = currentBalance;
      
      // Calculate compound interest for this year
      currentBalance = principal * Math.pow(1 + rate / frequency, frequency * year);
      
      const interestEarnedThisYear = currentBalance - yearStartBalance;
      accumulatedInterest += interestEarnedThisYear;

      timeline.push({
        year,
        balance: Math.round(currentBalance * 100) / 100,
        interestEarned: Math.round(interestEarnedThisYear * 100) / 100,
      });
    }

    return {
      finalBalance: Math.round(currentBalance * 100) / 100,
      totalInterestEarned: Math.round(accumulatedInterest * 100) / 100,
      timeline,
    };
  }

  /**
   * Deterministic Loan Amortization Simulation
   * M = P * (r(1+r)^n) / ((1+r)^n - 1)
   *
   * @param principal Loan amount ($)
   * @param annualRate Annual interest rate (e.g. 0.05 for 5%)
   * @param termMonths Loan duration (in months)
   */
  public static simulateAmortization(
    principal: number,
    annualRate: number,
    termMonths: number
  ): AmortizationResult {
    const monthlyRate = annualRate / 12;
    
    // Calculate exact monthly payment
    let monthlyPayment = 0;
    if (monthlyRate === 0) {
      monthlyPayment = principal / termMonths;
    } else {
      monthlyPayment =
        (principal * (monthlyRate * Math.pow(1 + monthlyRate, termMonths))) /
        (Math.pow(1 + monthlyRate, termMonths) - 1);
    }

    const schedule: Array<{
      month: number;
      payment: number;
      principalPaid: number;
      interestPaid: number;
      remainingBalance: number;
    }> = [];

    let remainingBalance = principal;
    let totalInterestPaid = 0;

    for (let month = 1; month <= termMonths; month++) {
      const interestPaid = remainingBalance * monthlyRate;
      const principalPaid = monthlyPayment - interestPaid;
      remainingBalance -= principalPaid;
      totalInterestPaid += interestPaid;

      // Correct decimal errors on the last payment
      const adjustedRemaining = Math.max(0, remainingBalance);

      schedule.push({
        month,
        payment: Math.round(monthlyPayment * 100) / 100,
        principalPaid: Math.round(principalPaid * 100) / 100,
        interestPaid: Math.round(interestPaid * 100) / 100,
        remainingBalance: Math.round(adjustedRemaining * 100) / 100,
      });

      remainingBalance = adjustedRemaining;
    }

    return {
      monthlyPayment: Math.round(monthlyPayment * 100) / 100,
      totalInterestPaid: Math.round(totalInterestPaid * 100) / 100,
      totalCost: Math.round((principal + totalInterestPaid) * 100) / 100,
      schedule,
    };
  }
}
