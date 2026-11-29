import { GeoPoint } from "../../../../../../../../../../../../subject_repositories/node-geo-point/src/geo-point.ts";

describe('GeoPoint.fromGeoJSON', () => {
  it('throws a TypeError when the argument is a string primitive', () => {
    let error: unknown;
    try {
      GeoPoint.fromGeoJSON('not an object' as any);
    } catch (e) {
      error = e;
    }
    expect(error).toBeInstanceOf(TypeError);
    expect((error as TypeError).message).toBe('GeoPoint: Argument must be an object');
  });
});