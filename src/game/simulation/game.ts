import { UPGRADES, STAFF, ADS, defaultManagement } from "../content/management";
import type { Management, Upgrade } from "../content/management";
import { LEGACY_PRICES, pricesFor, type Economy } from "../content/price-rules";
import { CUSTOMERS, ITEM_KEYS, WEATHER } from "../content/catalog";
import type { Item, Weather } from "../content/catalog";
import { LOCATIONS, LOCATION_IDS, isLocation, defaultLocationStats } from "../content/locations";
import type { LocationId } from "../content/locations";
import { locationConditions, type DayConditions } from "../content/day-conditions";
import { actualWeather, periodTraffic, weatherPeriod, type Three, type WeatherPeriods } from "./weather-periods";
import { CUSTOMER_PROFILES, LOCATION_CUSTOMER_WEIGHTS } from "../content/customer-profiles";
import { minimumPackCost, supplyPacks } from "../content/supply-packs";
import { consumeCosts, inventoryValues, paidQuantity, totalCost, withInventoryCosts, type InventoryCosts } from "./inventory-costs";

export interface LocationRating { readonly satisfaction: number; readonly popularity: number }
export interface BusinessDay {
    readonly supplyModel?: "on-demand-v1";
    readonly inventoryModel?: "weighted-packs-v1";
    readonly periods?: WeatherPeriods;
    readonly activePeriod?: 0 | 1 | 2;
    readonly conditions?: DayConditions;
    readonly customerModel?: "purchase-first-v1" | "eleven-profiles-v1";
    readonly location: LocationId;
    readonly from: LocationId;
    readonly traffic: number;
    readonly budget: number;
    readonly weights: readonly number[];
    readonly patienceTicks: number;
    readonly arrivalEvery: number;
    readonly serviceTicks: number;
    readonly satisfaction: number;
    readonly popularity: number;
    readonly rent: number;
    readonly moveFee: number;
    readonly paid: true;
}

export type Stock = Readonly<Record<Item, number>>;
export interface Recipe { readonly lemon: number; readonly sugar: number; readonly ice: number }
export type TasteComplaint = "too-weak" | "too-warm" | "too-sour" | "too-sweet";
export interface RecipeTaste {
    readonly quality: number;
    readonly score: number;
    readonly preferredIce: number;
    readonly complaints: readonly TasteComplaint[];
}
export interface Plan { readonly recipe: Recipe; readonly price: number }
export interface Daily {
    readonly freeIceUsed: number;
    readonly capital: number;
    readonly wages: number;
    readonly advertising: number;
    readonly model: "cup" | "pitcher";
    readonly pitchersMade: number;
    readonly meltedIce: number;
    readonly visitors: number;
    readonly sold: number;
    readonly rejected: number;
    readonly priceRejected: number;
    readonly passed: number;
    readonly soldOut: number;
    readonly abandoned: number;
    readonly revenue: number;
    readonly cost: number;
    readonly purchases: number;
    readonly rent: number;
    readonly moveFee: number;
    readonly satisfactionTotal: number;
}
export interface State {
    readonly economy?: Economy;
    readonly inventoryCosts?: InventoryCosts;
    readonly management: Management;
    readonly phase: "preparation" | "selling" | "results";
    readonly day: number;
    readonly cash: number;
    readonly openingCash: number;
    readonly stock: Stock;
    readonly freeIce: number;
    readonly pitcherCups: number;
    readonly plan: Plan;
    readonly weather: Weather;
    readonly weatherForecast?: Three<Weather>;
    readonly customerProfileModel?: "eleven-profiles-v1";
    readonly reputation: number;
    readonly seed: number;
    readonly daily: Daily;
    readonly location: LocationId;
    readonly pendingLocation: LocationId | null;
    readonly unlocked: readonly LocationId[];
    readonly locationStats: Readonly<Record<LocationId, LocationRating>>;
    readonly lifetimeRevenue: number;
    readonly business: BusinessDay | null;
}
export interface CustomerEvent {
    readonly id: number;
    readonly kind: "bought" | "price" | "passed" | "sold-out" | "abandoned";
    readonly profile: number;
    readonly satisfaction: number | null;
    readonly tasteComplaints: readonly TasteComplaint[];
}
export interface Visitor {
    readonly id: number;
    readonly profile: number;
    readonly intent: "buy" | "price" | "passed";
    readonly willingness: number;
}

const emptyDaily = (meltedIce = 0): Daily => ({ freeIceUsed: 0, capital: 0, wages: 0, advertising: 0, model: "pitcher", pitchersMade: 0, meltedIce,
    visitors: 0, sold: 0, rejected: 0, priceRejected: 0, passed: 0, soldOut: 0, abandoned: 0,
    revenue: 0, cost: 0, purchases: 0, rent: 0, moveFee: 0, satisfactionTotal: 0 });
const PITCHER_CUPS = [10, 11, 12, 14, 16, 20, 25, 33] as const;
export const cupsPerPitcher = (recipe: Recipe): number => PITCHER_CUPS[recipe.ice];
export const pitcherCost = (recipe: Recipe, costs = LEGACY_PRICES.unitCosts): number =>
    recipe.lemon * costs.lemon + recipe.sugar * costs.sugar +
    recipe.ice * cupsPerPitcher(recipe) * costs.ice;
const clamp = (n: number, min = 0, max = 1) => Math.max(min, Math.min(max, n));
function integer(n: number, min: number, max: number, label: string): void {
    if (!Number.isSafeInteger(n) || n < min || n > max) throw new Error(`${label} must be ${min}–${max}.`);
}
function phase(state: State, expected: State["phase"]): void {
    if (state.phase !== expected) throw new Error(`This action requires ${expected}.`);
}
function random(seed: number): { seed: number; value: number } {
    const next = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return { seed: next, value: next / 4294967296 };
}
function forecast(seed: number): { seed: number; weather: Weather } {
    const roll = random(seed);
    return { seed: roll.seed, weather: WEATHER[Math.floor(roll.value * WEATHER.length)] };
}
export const INITIAL_CAPITAL = 4000;
export function newGame(seed = 2026): State {
    integer(seed, 0, 4294967295, "Seed");
    return { management: defaultManagement(), phase: "preparation", day: 1, cash: INITIAL_CAPITAL, openingCash: INITIAL_CAPITAL,
        stock: { lemon: 0, sugar: 0, ice: 0, cup: 0 }, freeIce: 0, pitcherCups: 0,
        plan: { recipe: { lemon: 6, sugar: 3, ice: 2 }, price: 150 },
        location: "neighborhood", pendingLocation: null, unlocked: ["neighborhood"],
        locationStats: defaultLocationStats(),
        lifetimeRevenue: 0, business: null,
        reputation: 0.5, daily: emptyDaily(), ...forecast(seed) };
}
/** Opt in only at a fresh unpaid day boundary, never while decoding or replaying a save. */
export function withWeatherForecast(state: State): State {
    phase(state, "preparation");
    if (state.business || state.weatherForecast) return state;
    const second = forecast(state.seed), third = forecast(second.seed);
    return { ...state, seed: third.seed, weatherForecast: [state.weather, second.weather, third.weather] };
}
/** Adopt a different customer roster only before a fresh, unpaid opening. */
export function withCustomerProfiles(state: State): State {
    phase(state, "preparation");
    return state.business || state.customerProfileModel ? state : { ...state, customerProfileModel: "eleven-profiles-v1" };
}
export const isPurchaseFirst = (state: State): boolean => state.business?.customerModel !== undefined;
export function setPlan(state: State, plan: Plan): State {
    phase(state, "preparation");
    integer(plan.price, 25, 500, "Price (cents)");
    integer(plan.recipe.lemon, 0, 20, "Lemon");
    integer(plan.recipe.sugar, 0, 10, "Sugar");
    integer(plan.recipe.ice, 0, 7, "Ice");
    if (state.business && (plan.price !== state.plan.price ||
        (["lemon", "sugar", "ice"] as const).some(item => plan.recipe[item] !== state.plan.recipe[item])))
        throw new Error("Today's recipe and price are fixed for this paid opening. Change them tomorrow.");
    return { ...state, plan: { price: plan.price, recipe: { ...plan.recipe } } };
}
export function buy(state: State, item: Item, quantity: number): State {
    return purchaseSupplies(state, item, quantity, pricesFor(state).unitCosts[item] * quantity);
}
function purchaseSupplies(state: State, item: Item, quantity: number, cost: number): State {
    phase(state, "preparation");
    if (!ITEM_KEYS.includes(item)) throw new Error("Unknown supply.");
    integer(quantity, 1, 999, "Quantity");
    if (state.stock[item] + quantity > 999) throw new Error("Storage limit is 999 per ingredient.");
    if (cost > state.cash) throw new Error("Not enough cash for these supplies.");
    return addSupplies(state, item, quantity, cost);
}
function addSupplies(state: State, item: Item, quantity: number, cost: number): State {
    return { ...state, cash: state.cash - cost, stock: { ...state.stock, [item]: state.stock[item] + quantity },
        ...(state.inventoryCosts ? { inventoryCosts: { ...state.inventoryCosts,
            values: { ...state.inventoryCosts.values, [item]: state.inventoryCosts.values[item] + cost } } } : {}),
        daily: { ...state.daily, purchases: state.daily.purchases + cost } };
}
export type PackOrder = Readonly<Record<Item, readonly number[]>>;
/** Counts select exact catalogued packs; callers cannot supply an arbitrary quote. */
export function buyPacks(state: State, order: PackOrder): State {
    phase(state, "preparation");
    for (const item of ITEM_KEYS) {
        if (!Array.isArray(order[item]) || order[item].length !== 3) throw new Error("Invalid supply packs.");
        for (const count of order[item]) integer(count, 0, 99, "Pack count");
    }
    if (ITEM_KEYS.every(item => order[item].every(count => count === 0))) throw new Error("Choose supplies before buying.");
    const adopted = withInventoryCosts(state);
    return ITEM_KEYS.reduce((next, item) => {
        const packs = supplyPacks(item, Boolean(adopted.inventoryCosts), pricesFor(adopted));
        const quantity = order[item].reduce((sum, count, i) => sum + count * packs[i].quantity, 0);
        integer(quantity, 0, 999, "Order quantity");
        const cost = order[item].reduce((sum, count, i) => sum + count * packs[i].price, 0);
        return quantity === 0 ? next : purchaseSupplies(next, item, quantity, cost);
    }, adopted);
}
/** Checkout is all-or-nothing: immutable intermediate states never escape on failure. */
export function buyOrder(state: State, order: Stock): State {
    phase(state, "preparation");
    for (const item of ITEM_KEYS) integer(order[item], 0, 999, "Order quantity");
    if (ITEM_KEYS.every(item => order[item] === 0)) throw new Error("Choose supplies before buying.");
    return ITEM_KEYS.reduce((next, item) => order[item] === 0 ? next : buy(next, item, order[item]), state);
}

export function unitCost(recipe: Recipe, freeIce = 0, state?: State, automatic = false): number {
    const free = Math.min(freeIce, recipe.ice * cupsPerPitcher(recipe));
    if (state?.inventoryCosts) {
        const values = state.inventoryCosts.values;
        const price = (item: Item): number => paidQuantity(state, item) > 0
            ? values[item] / paidQuantity(state, item)
            : automatic ? pricesFor(state).unitCosts[item]
            : supplyPacks(item, true, pricesFor(state))[0].price / supplyPacks(item, true, pricesFor(state))[0].quantity;
        return (recipe.lemon * price("lemon") + recipe.sugar * price("sugar") +
            (recipe.ice * cupsPerPitcher(recipe) - free) * price("ice")) / cupsPerPitcher(recipe) + price("cup");
    }
    const costs = state ? pricesFor(state).unitCosts : LEGACY_PRICES.unitCosts;
    return (pitcherCost(recipe, costs) - free * costs.ice) / cupsPerPitcher(recipe) + costs.cup;
}
export function capacity(state: State): number {
    const { stock, plan: { recipe } } = state;
    const legacy = state.business !== null && !isPurchaseFirst(state);
    const newPitchers = Math.min(recipe.lemon === 0 ? Infinity : Math.floor(stock.lemon / recipe.lemon),
        recipe.sugar === 0 ? Infinity : Math.floor(stock.sugar / recipe.sugar),
        !legacy || recipe.ice === 0 ? Infinity : Math.floor(stock.ice / (recipe.ice * cupsPerPitcher(recipe))));
    const iceCups = legacy || recipe.ice === 0 ? Infinity : Math.floor(stock.ice / recipe.ice);
    return Math.min(stock.cup, iceCups, state.pitcherCups + newPitchers * cupsPerPitcher(recipe));
}
function missingSupplies(state: State, pitcher: boolean, serving: boolean): Stock {
    const { recipe } = state.plan;
    return {
        lemon: pitcher ? Math.max(0, recipe.lemon - state.stock.lemon) : 0,
        sugar: pitcher ? Math.max(0, recipe.sugar - state.stock.sugar) : 0,
        ice: serving ? Math.max(0, recipe.ice - state.stock.ice) : 0,
        cup: serving ? Math.max(0, 1 - state.stock.cup) : 0,
    };
}
function supplyCost(state: State, missing: Stock): number {
    const costs = pricesFor(state).unitCosts;
    return ITEM_KEYS.reduce((total, item) => total + missing[item] * costs[item], 0);
}
function buyMissing(state: State, missing: Stock): State {
    const costs = pricesFor(state).unitCosts;
    return ITEM_KEYS.reduce((next, item) => missing[item] > 0
        ? addSupplies(next, item, missing[item], missing[item] * costs[item]) : next, state);
}
export function canServe(state: State): boolean {
    return state.business?.supplyModel === "on-demand-v1"
        ? state.cash >= supplyCost(state, missingSupplies(state, state.pitcherCups === 0, true))
        : capacity(state) > 0;
}
export function automaticOpeningCost(state: State): number {
    const { fees, ice } = openingCosts(state);
    const stocked = { ...state, stock: { ...state.stock, ice: state.stock.ice + ice } };
    return fees + supplyCost(stocked, missingSupplies(stocked, state.pitcherCups === 0, true));
}
/** Recovered from original 1.1.6 and cross-checked against live TEST days. */
export function recipeTaste(recipe: Recipe, temperature: number): RecipeTaste {
    const preferredIce = clamp(Math.ceil((temperature - 25) / 5), 0, 7);
    const complaints: TasteComplaint[] = [];
    let score = 100;
    if (temperature > 5 * (recipe.ice + 4) + 5) {
        score = 50;
        complaints.push("too-warm");
    }
    const dilution = Math.trunc(10000 / (100 - 10 * recipe.ice));
    const concentration = Math.trunc(4 * dilution / 10) + 2 * Math.trunc(2 * dilution / 10);
    if (concentration - 10 * (2 * recipe.sugar + recipe.lemon) > 20) {
        score -= 60;
        complaints.push("too-weak");
    } else if (2 * recipe.sugar - recipe.lemon > 1) {
        score -= 40;
        complaints.push("too-sweet");
    } else if (2 * recipe.sugar - recipe.lemon < -1) {
        score -= 50;
        complaints.push("too-sour");
    }
    return { quality: clamp(score / 100), score, preferredIce, complaints };
}
export function quality(recipe: Recipe, temperature: number): number {
    return recipeTaste(recipe, temperature).quality;
}
/** Frozen alpha13 rule for paid openings created before the new customer model. */
function legacyQuality(recipe: Recipe, temperature: number): number {
    const balance = Math.abs(recipe.lemon / recipe.sugar - 2) * 0.2;
    const ice = temperature >= 30 ? 4 : temperature >= 25 ? 3 : temperature >= 21 ? 2 : 1;
    return clamp(1 - balance - Math.abs(recipe.ice - ice) * 0.12);
}
export function demand(plan: Plan, weather: Weather, reputation: number, profile: number, variation: number, legacyTaste = false,
    budget: number = CUSTOMERS[profile].budget): {
    willingness: number; probability: number;
} {
    // Customers cannot know today's recipe before tasting it. Existing paid
    // openings retain the old model so replacing the game never rewrites their day.
    const taste = legacyTaste ? legacyQuality(plan.recipe, weather.temperature) : 1;
    const willingness = Math.round((115 + (weather.temperature - 18) * 5 + taste * 75 + reputation * 40)
        * budget * (0.85 + variation * 0.3));
    const probability = clamp(0.25 + taste * 0.35 + reputation * 0.2 + (weather.temperature - 18) * 0.008
        - plan.price / 1000 - (weather.label === "Rainy" ? 0.08 : 0), 0.03, 0.95);
    return { willingness, probability };
}
/** Purchased ice makers produce free ice, bounded by output and storage space. */
export function openingCosts(state: State): { fees: number; ice: number } {
    if (state.business) return { fees: 0, ice: 0 };
    const id = state.pendingLocation ?? state.location;
    const location = pricesFor(state).locations[id];
    const fees = location.rent + (id === state.location ? 0 : location.moveFee) +
        pricesFor(state).wages[state.management.staff] + pricesFor(state).advertising[state.management.advertising];
    const ice = Math.min(999 - state.stock.ice, state.management.upgrades.iceMaker * 60);
    return { fees, ice };
}
/** Preview the same opening stock used by openDay, including free ice production. */
export function openingReadiness(state: State): { cups: number; missing: Stock } {
    const stock = { ...state.stock, ice: state.stock.ice + openingCosts(state).ice };
    const recipe = state.plan.recipe;
    const needsPitcher = state.pitcherCups === 0;
    return { cups: capacity({ ...state, stock }), missing: {
        lemon: Math.max(0, (needsPitcher ? recipe.lemon : 0) - stock.lemon),
        sugar: Math.max(0, (needsPitcher ? recipe.sugar : 0) - stock.sugar),
        ice: Math.max(0, (state.business && !isPurchaseFirst(state)
            ? needsPitcher ? recipe.ice * cupsPerPitcher(recipe) : 0 : recipe.ice) - stock.ice),
        cup: Math.max(0, 1 - stock.cup),
    } };
}
/** Lemons/sugar are prepared by pitcher; new days add ice when a cup sells. */
function makePitcher(state: State): State {
    const recipe = state.plan.recipe;
    const ice = isPurchaseFirst(state) ? 0 : recipe.ice * cupsPerPitcher(recipe);
    const freeIceUsed = Math.min(state.freeIce, ice);
    const consumed = consumeCosts(state, { lemon: recipe.lemon, sugar: recipe.sugar, ice: ice - freeIceUsed, cup: 0 });
    return { ...state, pitcherCups: cupsPerPitcher(recipe),
        ...(consumed.inventoryCosts ? { inventoryCosts: consumed.inventoryCosts } : {}),
        stock: { ...state.stock, lemon: state.stock.lemon - recipe.lemon,
            sugar: state.stock.sugar - recipe.sugar, ice: state.stock.ice - ice },
        freeIce: state.freeIce - freeIceUsed,
        daily: { ...state.daily, pitchersMade: state.daily.pitchersMade + 1,
            freeIceUsed: state.daily.freeIceUsed + freeIceUsed,
            cost: state.daily.cost + consumed.cost } };
}
export function openDay(state: State, automaticSupplies = false): State {
    phase(state, "preparation");
    // A restored, already-paid opening checkpoint replays the same day without another fee.
    if (state.business) {
        if (!canServe(state)) throw new Error(state.business.supplyModel
            ? "Not enough cash for the first pitcher and cup."
            : "Buy enough supplies for one pitcher and a cup before opening.");
        return { ...(state.pitcherCups === 0 ? makePitcher(state) : state), phase: "selling" };
    }
    const id = state.pendingLocation ?? state.location;
    const location = LOCATIONS[id], rating = state.locationStats[id];
    const quote = pricesFor(state).locations[id];
    const moveFee = id === state.location ? 0 : quote.moveFee;
    const staff = STAFF[state.management.staff], advertising = ADS[state.management.advertising];
    const { fees, ice } = openingCosts(state);
    if (!automaticSupplies && openingReadiness(state).cups === 0)
        throw new Error("Buy enough supplies for one pitcher and a cup before opening.");
    if (state.cash < fees)
        throw new Error("Not enough cash for opening costs. Reduce advertising, dismiss staff or return to the free Neighborhood.");
    if (automaticSupplies && state.cash < automaticOpeningCost(state))
        throw new Error("Not enough cash for the first pitcher and cup.");
    const actual = state.weatherForecast ? actualWeather(state.weatherForecast, state.seed) : null;
    let quotas = actual?.actual.map(weather => Math.round(singleWeatherTraffic(state, id, weather) / 3)) as unknown as Three<number> | undefined;
    if (quotas && periodTraffic(quotas) === 0) quotas = [1, 0, 0];
    const periods: WeatherPeriods | undefined = actual && quotas ? { model: "arrival-periods-v1", actual: actual.actual, quotas } : undefined;
    const business: BusinessDay = { customerModel: state.customerProfileModel ?? "purchase-first-v1",
        ...(automaticSupplies ? { supplyModel: "on-demand-v1" as const } : {}),
        ...(state.inventoryCosts ? { inventoryModel: "weighted-packs-v1" as const } : {}),
        ...(periods ? { periods, activePeriod: weatherPeriod(periods.quotas, 1) }
            : { conditions: locationConditions(state.day, id, state.weather) }), location: id, from: state.location,
        traffic: periods ? periodTraffic(periods.quotas) : expectedTraffic(state, id),
        budget: location.budget, weights: [...(state.customerProfileModel ? LOCATION_CUSTOMER_WEIGHTS[id] : location.weights)], patienceTicks: location.patience + staff.patience,
        arrivalEvery: Math.max(1, Math.round(location.arrival / advertising.traffic)), serviceTicks: 8 - state.management.upgrades.blender - staff.speed, satisfaction: rating.satisfaction,
        popularity: rating.popularity, rent: quote.rent, moveFee, paid: true };
    const opened: State = { ...state, ...(actual ? { seed: actual.seed } : {}), phase: "selling", location: id, pendingLocation: null, business,
        reputation: rating.satisfaction, cash: state.cash - fees, stock: { ...state.stock, ice: state.stock.ice + ice }, freeIce: state.freeIce + ice,
        daily: { ...state.daily, rent: quote.rent, moveFee, wages: pricesFor(state).wages[state.management.staff],
            advertising: pricesFor(state).advertising[state.management.advertising] } };
    return makePitcher(automaticSupplies ? buyMissing(opened, missingSupplies(opened, true, false)) : opened);
}
export function reserveLocation(state: State, id: LocationId | null): State {
    phase(state, "preparation");
    if (state.business) throw new Error("Today's location is already paid. Change locations after this day.");
    if (id !== null && (!isLocation(id) || !state.unlocked.includes(id))) throw new Error("This location is locked.");
    return { ...state, pendingLocation: id === state.location ? null : id };
}
export function expectedTraffic(state: State, id = state.pendingLocation ?? state.location): number {
    if (state.business) return state.business.traffic;
    if (state.weatherForecast) return Math.max(1, state.weatherForecast.reduce((sum, weather) =>
        sum + Math.round(singleWeatherTraffic(state, id, weather) / 3), 0));
    return singleWeatherTraffic(state, id, state.weather);
}
function singleWeatherTraffic(state: State, id: LocationId, weather: Weather): number {
    const conditions = locationConditions(state.day, id, weather);
    const base = id === "mall" ? 40 : weather.traffic;
    return Math.max(1, Math.round(base * LOCATIONS[id].traffic * conditions.weatherFactor * conditions.newsFactor *
        (0.8 + 0.4 * state.locationStats[id].popularity) * ADS[state.management.advertising].traffic));
}
export function effectiveWeather(state: State): Weather {
    if (state.business?.periods) {
        const weather = state.business.periods.actual[state.business.activePeriod!];
        return { ...weather, temperature: state.location === "mall" ? 20 : weather.temperature };
    }
    const temperature = state.business ? state.business.conditions?.temperature ?? state.weather.temperature
        : locationConditions(state.day, state.pendingLocation ?? state.location, state.weather).temperature;
    return { ...state.weather, temperature };
}
/** All occupied actual periods, or the forecast before opening, for preparation/report advice. */
export function weatherTemperatures(state: State): readonly number[] {
    const periods = state.business?.periods;
    const readings = periods ? periods.actual.filter((_, index) => periods.quotas[index] > 0)
        : state.business ? null : state.weatherForecast;
    if (!readings) return [effectiveWeather(state).temperature];
    const location = state.business ? state.location : state.pendingLocation ?? state.location;
    return readings.map(weather => location === "mall" ? 20 : weather.temperature);
}
export const dayTraffic = (state: State): number => state.business?.traffic ?? state.weather.traffic;
export function unlockLocations(unlocked: readonly LocationId[], days: number, revenue: number, satisfaction: number): readonly LocationId[] {
    return LOCATION_IDS.filter(id => unlocked.includes(id) || (days >= LOCATIONS[id].days &&
        revenue >= LOCATIONS[id].revenue && satisfaction >= LOCATIONS[id].satisfaction));
}
/** Minimum legal one-pitcher purchase; no automatic reset or sale of leftover inventory. */
export function isBankrupt(state: State): boolean {
    if (state.phase !== "preparation") return false;
    if (state.pitcherCups > 0 && capacity(state) > 0) return false;
    // A paid recipe is fixed; an unpaid day can still sell a weak, zero-ingredient drink.
    const missing = state.business ? openingReadiness(state).missing
        : { lemon: 0, sugar: 0, ice: 0, cup: Math.max(0, 1 - state.stock.cup) };
    const needed = ITEM_KEYS.reduce((total, item) => total + (state.inventoryCosts
        ? minimumPackCost(item, missing[item], 999 - state.stock[item], pricesFor(state)) : missing[item] * pricesFor(state).unitCosts[item]), 0);
    return state.cash < needed;
}
export function drawVisitor(state: State, id: number): { state: State; visitor: Visitor } {
    phase(state, "selling");
    if (state.business?.periods) state = { ...state, business: { ...state.business,
        activePeriod: weatherPeriod(state.business.periods.quotas, id) } };
    const a = random(state.seed), b = random(a.seed), c = random(b.seed);
    const weights = state.business!.weights;
    let profile = 0, roll = a.value * weights.reduce((total, weight) => total + weight, 0);
    while (profile < weights.length - 1 && roll >= weights[profile]) roll -= weights[profile++];
    const group = state.business!.customerModel === "eleven-profiles-v1" ? CUSTOMER_PROFILES[profile] : null;
    const decision = demand(state.plan, effectiveWeather(state), state.business!.satisfaction, profile, b.value,
        !isPurchaseFirst(state), group ? group.preferredPrice / 150 : CUSTOMERS[profile].budget);
    const willingness = Math.round(Math.min(decision.willingness, group?.maximumPrice ?? Infinity) * state.business!.budget);
    const intent: Visitor["intent"] = state.plan.price > willingness ? "price"
        : c.value >= decision.probability ? "passed" : "buy";
    return { state: { ...state, seed: c.seed }, visitor: { id, profile, intent, willingness } };
}
export function settleVisitor(state: State, visitor: Visitor, outcome?: "abandoned"): { state: State; event: CustomerEvent } {
    phase(state, "selling");
    const kind: CustomerEvent["kind"] = outcome ?? (visitor.intent !== "buy" ? visitor.intent
        : canServe(state) ? "bought" : "sold-out");
    const sold = kind === "bought";
    if (sold && state.business?.supplyModel === "on-demand-v1")
        state = buyMissing(state, missingSupplies(state, state.pitcherCups === 0, true));
    if (sold && state.pitcherCups === 0) state = makePitcher(state);
    const currentModel = isPurchaseFirst(state);
    const taste = recipeTaste(state.plan.recipe, effectiveWeather(state).temperature);
    // Derive a reproducible taste draw without consuming arrival randomness.
    // Every buyer samples the same draw regardless of the chosen recipe.
    const tasteDraw = Math.floor(random((state.seed ^ Math.imul(visitor.id, 0x9e3779b1)) >>> 0).value * 101);
    const satisfaction = !sold ? null : currentModel ? (tasteDraw <= taste.score ? 100 : 0)
        : Math.round(clamp(legacyQuality(state.plan.recipe, state.weather.temperature) * 0.8
            + clamp(1 - state.plan.price / (visitor.willingness * 1.4)) * 0.2) * 100);
    const usedIce = sold && currentModel ? state.plan.recipe.ice : 0;
    const freeIceUsed = Math.min(state.freeIce, usedIce);
    const consumed = consumeCosts(state, { lemon: 0, sugar: 0, ice: usedIce - freeIceUsed, cup: Number(sold) });
    const stock: Stock = sold ? { ...state.stock, cup: state.stock.cup - 1, ice: state.stock.ice - usedIce } : state.stock;
    const daily: Daily = { ...state.daily, visitors: state.daily.visitors + 1,
        sold: state.daily.sold + Number(sold), rejected: state.daily.rejected + Number(kind === "price" || kind === "passed"),
        priceRejected: state.daily.priceRejected + Number(kind === "price"),
        passed: state.daily.passed + Number(kind === "passed"),
        soldOut: state.daily.soldOut + Number(kind === "sold-out"),
        abandoned: state.daily.abandoned + Number(kind === "abandoned"),
        revenue: state.daily.revenue + (sold ? state.plan.price : 0),
        cost: state.daily.cost + consumed.cost,
        freeIceUsed: state.daily.freeIceUsed + freeIceUsed,
        satisfactionTotal: state.daily.satisfactionTotal + (satisfaction ?? 0) };
    const finished = daily.visitors >= dayTraffic(state);
    const oldRating = state.locationStats[state.location];
    const satisfactionCount = daily.sold + (currentModel ? daily.priceRejected + daily.soldOut + daily.abandoned : 0);
    const satisfactionRating = finished && daily.sold > 0 ?
        clamp(oldRating.satisfaction * 0.65 + daily.satisfactionTotal / satisfactionCount / 100 * 0.35) : oldRating.satisfaction;
    const locationStats = finished && daily.sold > 0 ? { ...state.locationStats,
        [state.location]: { satisfaction: satisfactionRating, popularity: oldRating.popularity * 0.8 + satisfactionRating * 0.2 } } : state.locationStats;
    const lifetimeRevenue = state.lifetimeRevenue + (finished ? daily.revenue : 0);
    const served: State = { ...state, stock, daily,
        ...(consumed.inventoryCosts ? { inventoryCosts: consumed.inventoryCosts } : {}),
        freeIce: state.freeIce - freeIceUsed, cash: state.cash + (sold ? state.plan.price : 0),
        pitcherCups: finished ? 0 : state.pitcherCups - Number(sold),
        phase: finished ? "results" : "selling",
        reputation: satisfactionRating, locationStats, lifetimeRevenue,
        unlocked: finished ? unlockLocations(state.unlocked, state.day, lifetimeRevenue, satisfactionRating) : state.unlocked };
    return { state: sold && !finished && !served.business?.supplyModel && served.pitcherCups === 0 && capacity(served) > 0 ? makePitcher(served) : served,
        event: { id: visitor.id, kind, profile: visitor.profile, satisfaction,
            tasteComplaints: sold && currentModel && satisfaction === 0 ? taste.complaints : [] } };
}
export function stepCustomer(state: State): { state: State; event: CustomerEvent } {
    const draw = drawVisitor(state, state.daily.visitors + 1);
    return settleVisitor(draw.state, draw.visitor);
}
export function nextDay(state: State): State {
    phase(state, "results");
    const { weatherForecast, ...previous } = state;
    const next: State = { ...previous, phase: "preparation", day: state.day + 1, openingCash: state.cash,
        stock: { ...state.stock, ice: Math.floor(state.stock.ice * state.management.upgrades.refrigerator / 2) },
        freeIce: Math.floor(state.freeIce * state.management.upgrades.refrigerator / 2), pitcherCups: 0,
        business: null, pendingLocation: null,
        daily: emptyDaily(state.stock.ice - Math.floor(state.stock.ice * state.management.upgrades.refrigerator / 2)), ...forecast(state.seed) };
    const retained = state.inventoryCosts ? {
        ...inventoryValues(state), ice: paidQuantity(state, "ice") === 0 ? 0
            : Math.round(inventoryValues(state).ice * paidQuantity(next, "ice") / paidQuantity(state, "ice")),
    } : null;
    const valued = retained ? { ...next, inventoryCosts: { values: retained, opening: totalCost(retained) } } : next;
    return weatherForecast ? withWeatherForecast(valued) : valued;
}
export function results(state: State): { profit: number; cashChange: number; satisfaction: number | null } {
    return { profit: state.daily.revenue - state.daily.cost - state.daily.rent - state.daily.moveFee - state.daily.wages - state.daily.advertising,
        cashChange: state.cash - state.openingCash,
        satisfaction: state.daily.sold === 0 ? null :
            Math[isPurchaseFirst(state) ? "floor" : "round"](
                state.daily.satisfactionTotal / satisfactionCustomers(state)) };
}
export function satisfactionCustomers(state: State): number {
    return state.daily.sold + (isPurchaseFirst(state)
        ? state.daily.priceRejected + state.daily.soldOut + state.daily.abandoned : 0);
}

function editableManagement(state: State): void {
    phase(state, "preparation");
    if (state.business) throw new Error("Management is fixed for this paid opening. Change it tomorrow.");
}
export function purchaseUpgrade(state: State, id: Upgrade): State {
    editableManagement(state);
    const item = UPGRADES[id];
    if (!Object.prototype.hasOwnProperty.call(UPGRADES, id)) throw new Error("Unknown upgrade.");
    const level = state.management.upgrades[id];
    if (level >= item.prices.length) throw new Error("This equipment is fully upgraded.");
    const price = pricesFor(state).upgrades[id][level];
    if (state.cash < price) throw new Error("Not enough cash for this upgrade.");
    return { ...state, cash: state.cash - price,
        ...(state.economy ? { economy: { ...state.economy, equipment: { ...state.economy.equipment,
            [id]: [...state.economy.equipment[id], price] } } } : {}),
        daily: { ...state.daily, capital: state.daily.capital + price },
        management: { ...state.management, upgrades: { ...state.management.upgrades, [id]: level + 1 } } };
}
export function hireStaff(state: State, id: Management["staff"]): State {
    editableManagement(state);
    if (!Object.prototype.hasOwnProperty.call(STAFF, id)) throw new Error("Unknown staff candidate.");
    return { ...state, management: { ...state.management, staff: id } };
}
export function selectAdvertising(state: State, id: Management["advertising"]): State {
    editableManagement(state);
    if (!Object.prototype.hasOwnProperty.call(ADS, id)) throw new Error("Unknown advertising.");
    return { ...state, management: { ...state.management, advertising: id } };
}
