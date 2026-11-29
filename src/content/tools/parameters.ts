/**
 * Every figure in the calculators that changes over time lives here, and only
 * here. No rate, ceiling or threshold is written inline in a calculation.
 *
 * ============================ READ BEFORE PUBLISH ===========================
 *
 * `PARAMETERS_VERIFIED` below is `false`. While it is false every calculator
 * renders a visible notice telling the reader that the statutory figures have
 * not been checked against the current period. Do not flip it to `true` until
 * each value in `parameters` has been confirmed against the official source
 * named in its comment for the period the site is being published in.
 *
 * These figures are re-set by the state at least twice a year (kıdem ceiling
 * and minimum wage on 1 January and 1 July; stamp duty by presidential
 * decree). A calculator quoting last period's ceiling does not produce an
 * approximate answer - it produces a confidently wrong one, on the website of
 * the lawyer whose name is on the page. That is the reason for the flag.
 *
 * `asOf` on each entry is displayed next to the result, so a reader can always
 * see which period the arithmetic used.
 * ===========================================================================
 */

export const PARAMETERS_VERIFIED = false;

export type DatedAmount = {
  /** Value in Turkish lira, or a plain ratio where the name says so. */
  value: number;
  /** Period the value belongs to, ISO date of the day it took effect. */
  asOf: string;
  /** Where to confirm it. */
  source: string;
  sourceUrl: string;
  /** Date the source and value were last checked. */
  checkedAt: string;
};

export const parameters = {
  /**
   * Severance ceiling per completed year of service (kıdem tazminatı tavanı).
   * Equals the highest civil-service retirement bonus and is republished with
   * every civil-service pay adjustment.
   * SOURCE: Hazine ve Maliye Bakanlığı, Kamu Mali Yönetimi Genel Tebliği.
   */
  severanceCeilingPerYear: {
    value: 73729.87,
    asOf: '2026-07-01',
    source: 'Çalışma ve Sosyal Güvenlik Bakanlığı - Kıdem Tazminatı Tavanı',
    sourceUrl: 'https://www.csgb.gov.tr/yayinlar/calisma-hayati-istatistikleri-e-bulteni/eylul-2026/ucret-ve-sendikal-istatistikler.html',
    checkedAt: '2026-11-29',
  } satisfies DatedAmount,

  /**
   * Gross monthly minimum wage. Drives the unemployment benefit ceiling and
   * the passive-period earnings base in the work-accident calculator.
   * SOURCE: Asgari Ücret Tespit Komisyonu kararı, Resmî Gazete.
   */
  minimumWageGrossMonthly: {
    value: 33030,
    asOf: '2026-01-01',
    source: 'Çalışma ve Sosyal Güvenlik Bakanlığı - 2026 Asgari Ücret',
    sourceUrl: 'https://www.csgb.gov.tr/poco-pages/asgari-ucret/',
    checkedAt: '2026-11-29',
  } satisfies DatedAmount,

  /**
   * Stamp duty withheld from severance pay, as a ratio (binde 7,59).
   * Severance is exempt from income tax; stamp duty is the only deduction.
   * SOURCE: 488 sayılı Damga Vergisi Kanunu, (1) sayılı tablo.
   */
  stampDutyRate: {
    value: 0.00759,
    asOf: '2021-01-01',
    source: 'Gelir İdaresi Başkanlığı - Damga Vergisi Kanunu Genel Tebliği Seri No: 71',
    sourceUrl: 'https://cdn.gib.gov.tr/api/gibportal-file/file/getFile?objectKey=MEVZUAT_TEBLIGLER%2FUNIVERSAL%2F2025%2F488_Teblig71.pdf',
    checkedAt: '2026-11-29',
  } satisfies DatedAmount,
} as const;

/** Official severance ceilings by termination-date validity period. */
export const severanceCeilingPeriods = [
  { asOf: '2016-01-01', through: '2016-06-30', value: 4092.53, checkedAt: '2026-11-29' },
  { asOf: '2016-07-01', through: '2016-12-31', value: 4297.21, checkedAt: '2026-11-29' },
  { asOf: '2017-01-01', through: '2017-06-30', value: 4426.16, checkedAt: '2026-11-29' },
  { asOf: '2017-07-01', through: '2017-12-31', value: 4732.48, checkedAt: '2026-11-29' },
  { asOf: '2018-01-01', through: '2018-06-30', value: 5001.76, checkedAt: '2026-11-29' },
  { asOf: '2018-07-01', through: '2018-12-31', value: 5434.42, checkedAt: '2026-11-29' },
  { asOf: '2019-01-01', through: '2019-06-30', value: 6017.60, checkedAt: '2026-11-29' },
  { asOf: '2019-07-01', through: '2019-12-31', value: 6379.86, checkedAt: '2026-11-29' },
  { asOf: '2020-01-01', through: '2020-06-30', value: 6730.15, checkedAt: '2026-11-29' },
  { asOf: '2020-07-01', through: '2020-12-31', value: 7117.17, checkedAt: '2026-11-29' },
  { asOf: '2021-01-01', through: '2021-06-30', value: 7638.96, checkedAt: '2026-11-29' },
  { asOf: '2021-07-01', through: '2021-12-31', value: 8284.51, checkedAt: '2026-11-29' },
  { asOf: '2022-01-01', through: '2022-06-30', value: 10848.59, checkedAt: '2026-11-29' },
  { asOf: '2022-07-01', through: '2022-12-31', value: 15371.40, checkedAt: '2026-11-29' },
  { asOf: '2023-01-01', through: '2023-06-30', value: 19982.83, checkedAt: '2026-11-29' },
  { asOf: '2023-07-01', through: '2023-12-31', value: 23489.83, checkedAt: '2026-11-29' },
  { asOf: '2024-01-01', through: '2024-06-30', value: 35058.58, checkedAt: '2026-11-29' },
  { asOf: '2024-07-01', through: '2024-12-31', value: 41828.42, checkedAt: '2026-11-29' },
  { asOf: '2025-01-01', through: '2025-06-30', value: 46655.43, checkedAt: '2026-11-29' },
  { asOf: '2025-07-01', through: '2025-12-31', value: 53919.68, checkedAt: '2026-11-29' },
  { asOf: '2026-01-01', through: '2026-06-30', value: 64948.77, checkedAt: '2026-11-29' },
  { asOf: '2026-07-01', through: '2026-12-31', value: 73729.87, checkedAt: '2026-11-29' },
] as const;

/* -------------------------------------------------------------------------- */
/* Statutory constants - set by primary legislation, not by periodic decree.   */
/* These change only when the statute itself is amended.                       */
/* -------------------------------------------------------------------------- */

/** 4857 s. İş Kanunu m.63 - weekly normal working time. */
export const WEEKLY_NORMAL_HOURS = 45;

/** 4857 s. İş Kanunu m.41 - annual overtime cap. */
export const ANNUAL_OVERTIME_HOUR_CAP = 270;

/** Monthly hours used to derive an hourly rate from a monthly salary (30 x 7,5). */
export const MONTHLY_WORK_HOURS = 225;

/** 4857 s. İş Kanunu m.41 - uplift over the hourly rate. */
export const OVERTIME_UPLIFT = 0.5; // fazla çalışma (> 45 saat)
export const EXTRA_TIME_UPLIFT = 0.25; // fazla sürelerle çalışma (sözleşme < 45)

/** 4857 s. İş Kanunu m.53 - annual paid leave by length of service. */
export const ANNUAL_LEAVE_DAYS = {
  upToFiveYears: 14, // 1 yıldan 5 yıla kadar (5 yıl dahil)
  fiveToFifteenYears: 20, // 5 yıldan fazla 15 yıldan az
  fifteenYearsOrMore: 26, // 15 yıl ve daha fazla
  /** m.53/son - floor for workers under 18 or over 50. */
  minimumForProtectedAges: 20,
} as const;

/** 4447 s. İşsizlik Sigortası Kanunu m.50. */
export const UNEMPLOYMENT = {
  /** Daily benefit = 40% of the average daily gross of the last four months. */
  rate: 0.4,
  /** Capped at 80% of the gross monthly minimum wage. */
  ceilingRatioOfMinimumWage: 0.8,
  /** Premium days in the last three years -> benefit days. */
  schedule: [
    { premiumDays: 600, benefitDays: 180 },
    { premiumDays: 900, benefitDays: 240 },
    { premiumDays: 1080, benefitDays: 300 },
  ],
} as const;

/** 5275 s. Ceza ve Güvenlik Tedbirlerinin İnfazı Hakkında Kanun m.107. */
export const PAROLE_RATIOS = {
  /** m.107/2 - general rule for offences committed on/after 30.03.2020. */
  general: 1 / 2,
  /** m.107/2 - listed offences (murder, sexual offences, drug trafficking, terror). */
  aggravated: 2 / 3,
  /** m.108 - repeat offenders. */
  repeatOffender: 3 / 4,
} as const;

/** Türk Medeni Kanunu m.495-501 (yasal miras payları) ve m.506 (saklı pay). */
export const INHERITANCE = {
  spouseWithDescendants: 1 / 4, // m.499/1
  spouseWithParents: 1 / 2, // m.499/2
  spouseWithGrandparents: 3 / 4, // m.499/3
  reserved: {
    descendants: 1 / 2, // m.506/1 - yasal payın yarısı
    parents: 1 / 4, // m.506/2 - yasal payın dörtte biri
  },
} as const;
