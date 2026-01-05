import React from "react";
import { View, Text, Pressable } from "react-native";
import i18n from "../src/i18n";

export default function LanguageSelector() {
  const changeLanguage = (lang: string) => {
    i18n.changeLanguage(lang);
  };

  return (
    <View
      style={{
        padding: 20,
        gap: 10,
        flexDirection: "row",
        alignItems: "center",
      }}
    >
      <Pressable
        onPress={() => changeLanguage("en")}
        style={{
          paddingVertical: 10,
          paddingHorizontal: 15,
          backgroundColor: "#eee",
          borderRadius: 8,
        }}
      >
        <Text style={{ fontSize: 16 }}>🇺🇸 English</Text>
      </Pressable>

      <Pressable
        onPress={() => changeLanguage("vi")}
        style={{
          paddingVertical: 10,
          paddingHorizontal: 15,
          backgroundColor: "#eee",
          borderRadius: 8,
        }}
      >
        <Text style={{ fontSize: 16 }}>🇻🇳 Tiếng Việt</Text>
      </Pressable>
    </View>
  );
}
