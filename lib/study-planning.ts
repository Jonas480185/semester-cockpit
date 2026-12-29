// Calendar reservations may cover six weeks at the user's request.
// Detailed content selection in study-planning-core remains rolling over 14 days.
export * from "./study-planning-core";
import { offsetDate, today } from "./model";
export const planningHorizon = (date = today()) => offsetDate(date, 41);
