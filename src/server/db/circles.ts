import { CircleService } from "@/server/domain/circles/service";
import { database } from "./runtime";

let service: CircleService | undefined;

export function circleService() {
  service ??= new CircleService(database());
  return service;
}
