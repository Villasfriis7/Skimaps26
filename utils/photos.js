import { placeCategory } from './places';
import credits from '../assets/photos/credits.json';

// EKSEMPELBILLEDER
//
// Appen har ingen rigtige fotos af de enkelte steder: stederne kommer fra
// OpenStreetMap, som ikke har billeder, og det skal virke i alle skiområder.
// I stedet ligger der en håndfuld frit licenserede fotos pr. kategori i
// assets/photos/places/ (kilder og licenser: assets/photos/CREDITS.md), og
// hvert sted får ét af dem. Billedet viser altså IKKE stedet selv - det står
// som "Example photo" på detaljesiden.
//
// Hvilket billede et sted får, bestemmer modellen (photoNumber i
// utils/resortModel.js), så det er det samme på kortet, i listen og på
// detaljesiden. Et sted kan også pege på et bestemt billede med `photo`
// (de fem udvalgte i data/pois.js), så de ikke ligner hinanden på Explore.
const PLACE_PHOTOS = {
  restaurant: [
    { file: 'restaurant-1.jpg', source: require('../assets/photos/places/restaurant-1.jpg') },
    { file: 'restaurant-2.jpg', source: require('../assets/photos/places/restaurant-2.jpg') },
    { file: 'restaurant-3.jpg', source: require('../assets/photos/places/restaurant-3.jpg') },
    { file: 'restaurant-4.jpg', source: require('../assets/photos/places/restaurant-4.jpg') },
    { file: 'restaurant-5.jpg', source: require('../assets/photos/places/restaurant-5.jpg') },
    { file: 'restaurant-6.jpg', source: require('../assets/photos/places/restaurant-6.jpg') },
  ],
  cafe: [
    { file: 'cafe-1.jpg', source: require('../assets/photos/places/cafe-1.jpg') },
    { file: 'cafe-2.jpg', source: require('../assets/photos/places/cafe-2.jpg') },
    { file: 'cafe-3.jpg', source: require('../assets/photos/places/cafe-3.jpg') },
  ],
  apres_ski: [
    { file: 'apres-1.jpg', source: require('../assets/photos/places/apres-1.jpg') },
    { file: 'apres-2.jpg', source: require('../assets/photos/places/apres-2.jpg') },
    { file: 'apres-3.jpg', source: require('../assets/photos/places/apres-3.jpg') },
  ],
  hotel: [
    { file: 'hotel-1.jpg', source: require('../assets/photos/places/hotel-1.jpg') },
    { file: 'hotel-2.jpg', source: require('../assets/photos/places/hotel-2.jpg') },
    { file: 'hotel-3.jpg', source: require('../assets/photos/places/hotel-3.jpg') },
    { file: 'hotel-4.jpg', source: require('../assets/photos/places/hotel-4.jpg') },
  ],
  ski_rental: [
    { file: 'rental-1.jpg', source: require('../assets/photos/places/rental-1.jpg') },
    { file: 'rental-2.jpg', source: require('../assets/photos/places/rental-2.jpg') },
  ],
};

function pick(place, model) {
  const list = PLACE_PHOTOS[placeCategory(place)];
  if (!list) return null;
  const number = Number.isInteger(place.photo) ? place.photo - 1 : model.photoNumber(place);
  return list[((number % list.length) + list.length) % list.length];
}

// Billedet for et sted, eller null for en kategori uden billeder.
// `place.photo` er et nummer (1 = første billede i stedets kategori).
export function placePhoto(place, model) {
  const photo = pick(place, model);
  return photo ? photo.source : null;
}

// Hvem har taget billedet, og under hvilken licens? Licenserne kræver, at det
// står dér, hvor billedet vises - detaljesiden viser det ved tryk på
// "Example photo". Returnerer { title, author, license, url } eller null.
export function placePhotoCredit(place, model) {
  const photo = pick(place, model);
  return (photo && credits[photo.file]) || null;
}

// Profilbilleder til eksempel-vennerne (de samme fire i alle skiområder).
// Portrætterne er fra randomuser.me, som er lavet til netop mock-ups.
const FRIEND_PHOTOS = {
  f1: require('../assets/photos/friends/emma.jpg'),
  f2: require('../assets/photos/friends/lucas.jpg'),
  f3: require('../assets/photos/friends/oliver.jpg'),
  f4: require('../assets/photos/friends/sophie.jpg'),
};

export function friendPhoto(friend) {
  return FRIEND_PHOTOS[friend.id] || null;
}
