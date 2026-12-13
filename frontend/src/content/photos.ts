// One photo slot per person. To use a real file, put it in public/people/ and change the path here.
const slot = (id: string) => `/people/${id}.svg`;

export const PHOTOS: Record<string, string> = {
  p1: slot("p1"), p2: slot("p2"), p3: slot("p3"), p4: slot("p4"), p5: slot("p5"),
};
