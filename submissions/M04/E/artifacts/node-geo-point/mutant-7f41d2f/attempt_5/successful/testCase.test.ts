import { GeoPoint } from "../../../../../../../../../../../../subject_repositories/node-geo-point/src/geo-point";

describe("GeoPoint.calculateDestination", () => {
  it("computes the correct destination point for a given distance and bearing", () => {
    const origin = new GeoPoint(45, 0);
    const destination = GeoPoint.calculateDestination(origin, 1000000, 45);

    expect(destination.latitude).toBeCloseTo(50.9194, 1);
    expect(destination.longitude).toBeCloseTo(10.1055, 1);
  });
});