import React from 'react';
import { View, Text, Image, Alert, TouchableOpacity } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { categoryMeta } from '../data/categoryMeta';
import { useResort } from '../context/ResortContext';
import { placeCategory } from '../utils/places';
import { placePhoto, placePhotoCredit, friendPhoto } from '../utils/photos';
import { openLink } from '../utils/links';
import { styles, colors } from '../styles/styles';

// Små byggeklodser til billederne i appen (se utils/photos.js for, hvor
// billederne kommer fra, og hvorfor de er eksempler).

// Kvadratisk billede af et sted til lister og kortets info-kort. Kategorier
// uden billeder får den farvede ikon-flise, som alle steder havde før.
export function PlaceThumb({ place, size = 52, style }) {
  const { model } = useResort();
  const photo = placePhoto(place, model);
  const meta = categoryMeta[placeCategory(place)] || categoryMeta.restaurant;
  const box = { width: size, height: size };
  if (!photo) {
    return (
      <View style={[styles.thumb, box, { backgroundColor: meta.bg }, style]}>
        <Ionicons name={meta.icon} size={Math.round(size * 0.42)} color={meta.color} />
      </View>
    );
  }
  return <Image source={photo} style={[styles.thumb, box, style]} resizeMode="cover" accessible={false} />;
}

// Stort billede øverst på detaljesiden. Mærkatet siger, at billedet er et
// eksempel og ikke viser stedet selv; et tryk på det viser fotograf og licens.
export function PlaceHero({ place }) {
  const { model } = useResort();
  const photo = placePhoto(place, model);
  if (!photo) return null;
  const credit = placePhotoCredit(place, model);
  const showCredit = () =>
    Alert.alert(
      'Example photo',
      `This photo does not show ${place.name}. SkiMaps has no photos of the places themselves yet.` +
        (credit ? `\n\nPhoto: ${credit.author}, ${credit.license}, via Wikimedia Commons (cropped).` : ''),
      [
        credit && { text: 'Open source page', onPress: () => openLink(credit.url) },
        { text: 'Close', style: 'cancel' },
      ].filter(Boolean)
    );
  return (
    <View style={styles.detailPhotoWrap}>
      <Image source={photo} style={styles.detailPhoto} resizeMode="cover" accessible={false} />
      <TouchableOpacity
        style={styles.photoTag}
        onPress={showCredit}
        accessibilityRole="button"
        accessibilityLabel="Example photo. Show photo credit"
        hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
      >
        <Text style={styles.photoTagText} maxFontSizeMultiplier={1.3}>
          Example photo
        </Text>
        <Ionicons name="information-circle-outline" size={14} color={colors.white} style={{ marginLeft: 4 }} />
      </TouchableOpacity>
    </View>
  );
}

// En vens profilbillede - eller forbogstavet i en farvet cirkel, hvis vennen
// ikke har et billede.
export function Avatar({ friend, size = 40, style }) {
  const photo = friendPhoto(friend);
  const circle = { width: size, height: size, borderRadius: size / 2 };
  if (photo) {
    return <Image source={photo} style={[circle, style]} resizeMode="cover" accessible={false} />;
  }
  return (
    <View style={[styles.avatar, circle, { backgroundColor: friend.color }, style]}>
      <Text style={[styles.avatarText, { fontSize: Math.round(size * 0.4) }]}>{friend.initials}</Text>
    </View>
  );
}
