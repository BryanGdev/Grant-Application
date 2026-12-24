export const US_STATES = ["Alabama","Alaska","Arizona","Arkansas","California","Colorado","Connecticut","Delaware","District of Columbia","Florida","Georgia","Hawaii","Idaho","Illinois","Indiana","Iowa","Kansas","Kentucky","Louisiana","Maine","Maryland","Massachusetts","Michigan","Minnesota","Mississippi","Missouri","Montana","Nebraska","Nevada","New Hampshire","New Jersey","New Mexico","New York","North Carolina","North Dakota","Ohio","Oklahoma","Oregon","Pennsylvania","Rhode Island","South Carolina","South Dakota","Tennessee","Texas","Utah","Vermont","Virginia","Washington","West Virginia","Wisconsin","Wyoming"] as const;

export const STATE_ABBREVIATIONS: Record<string, string> = { AL:"Alabama",AK:"Alaska",AZ:"Arizona",AR:"Arkansas",CA:"California",CO:"Colorado",CT:"Connecticut",DE:"Delaware",DC:"District of Columbia",FL:"Florida",GA:"Georgia",HI:"Hawaii",ID:"Idaho",IL:"Illinois",IN:"Indiana",IA:"Iowa",KS:"Kansas",KY:"Kentucky",LA:"Louisiana",ME:"Maine",MD:"Maryland",MA:"Massachusetts",MI:"Michigan",MN:"Minnesota",MS:"Mississippi",MO:"Missouri",MT:"Montana",NE:"Nebraska",NV:"Nevada",NH:"New Hampshire",NJ:"New Jersey",NM:"New Mexico",NY:"New York",NC:"North Carolina",ND:"North Dakota",OH:"Ohio",OK:"Oklahoma",OR:"Oregon",PA:"Pennsylvania",RI:"Rhode Island",SC:"South Carolina",SD:"South Dakota",TN:"Tennessee",TX:"Texas",UT:"Utah",VT:"Vermont",VA:"Virginia",WA:"Washington",WV:"West Virginia",WI:"Wisconsin",WY:"Wyoming" };

export const SERVICE_SCOPES = [
  { id: "neighborhood", label: "A neighborhood or small area", rank: 1 },
  { id: "city", label: "A city or town", rank: 2 },
  { id: "county", label: "One or a few counties", rank: 3 },
  { id: "region", label: "A multi-county or multi-state region", rank: 4 },
  { id: "state", label: "Statewide", rank: 5 },
  { id: "national", label: "National", rank: 6 },
] as const;

export type ServiceScope = (typeof SERVICE_SCOPES)[number]["id"];

export function scopeRank(scope: string): number {
  return SERVICE_SCOPES.find((item) => item.id === scope)?.rank ?? 0;
}

// Patterns are matched against funder text to decide whether a listing is aimed at a group.
export const POPULATION_GROUPS = [
  { id: "children", label: "Children (under 12)", pattern: /\b(children|child|elementary|early childhood|preschool|pre-k)\b/i },
  { id: "youth", label: "Youth and teens", pattern: /\b(youth|teens?|teenagers?|adolescents?|juvenile)\b/i },
  { id: "young_adults", label: "Young adults", pattern: /\b(young adults?|opportunity youth|transition[- ]age)\b/i },
  { id: "seniors", label: "Older adults", pattern: /\b(seniors?|older adults?|elderly|healthy aging|aging adults?|aging population)\b/i },
  { id: "women_girls", label: "Women and girls", pattern: /\b(women|woman|girls?|female|mothers?)\b/i },
  { id: "black", label: "Black / African American communities", pattern: /\b(african[- ]american|black[- ](?:communit\w+|youth|women|men|girls|boys|families|people|residents|owned|led|-led|led)|black-led)\b/i },
  { id: "hispanic", label: "Hispanic / Latino communities", pattern: /\b(hispanic|latino|latina|latinx|latine)\b/i },
  { id: "native", label: "Native American / Indigenous communities", pattern: /\b(native american|american indian|alaska native|indigenous|native hawaiian)\b/i },
  { id: "aapi", label: "Asian American / Pacific Islander communities", pattern: /\b(asian american|pacific islander|aapi|aanhpi)\b/i },
  { id: "immigrants", label: "Immigrants and refugees", pattern: /\b(immigrants?|refugees?|newcomers?|asylum)\b/i },
  { id: "lgbtq", label: "LGBTQ+ people", pattern: /\b(lgbtq\+?|lgbtqia\+?|lgbt|transgender|queer)\b/i },
  { id: "disabilities", label: "People with disabilities", pattern: /\b(disabilit(?:y|ies)|disabled|special needs|autis\w*)\b/i },
  { id: "veterans", label: "Veterans and military families", pattern: /\b(veterans?|military families|service members?)\b/i },
  { id: "low_income", label: "People with low incomes", pattern: /\b(low[- ]income|poverty|economically disadvantaged)\b/i },
  { id: "rural", label: "Rural communities", pattern: /\brural\b/i },
  { id: "homeless", label: "People experiencing homelessness", pattern: /\b(homeless|unhoused|housing instability)\b/i },
  { id: "reentry", label: "Justice-involved / reentry", pattern: /\b(formerly incarcerated|reentry|re-entry|justice[- ]involved|returning citizens)\b/i },
  { id: "survivors", label: "Survivors of violence or trafficking", pattern: /\b(survivors?|domestic violence|sexual assault|trafficking)\b/i },
] as const;

export type PopulationGroupId = (typeof POPULATION_GROUPS)[number]["id"];

export function populationLabel(id: string): string {
  return POPULATION_GROUPS.find((group) => group.id === id)?.label ?? id;
}

export function statesIn(text: string): string[] {
  const cleaned = text.replace(/West Virginia/gi, " ");
  const found = US_STATES.filter((state) => state !== "West Virginia" && new RegExp(`\\b${state}\\b`, "i").test(cleaned));
  return /West Virginia/i.test(text) ? [...found, "West Virginia"] : found;
}

export const FUNDING_NEEDS = ["Program costs", "Staffing", "Operating", "Equipment", "Capital", "Research & evaluation", "Unrestricted"] as const;

