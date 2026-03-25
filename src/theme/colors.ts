export interface AppPalette {
  background: string;
  surface: string;
  surfaceElevated: string;
  surfaceContrast: string;
  border: string;
  textPrimary: string;
  textSecondary: string;
  textMuted: string;
  accent: string;
  accentMuted: string;
  tabBarBackground: string;
  tabBarBorder: string;
  success: string;
  warning: string;
  danger: string;
}

export const colors: { light: AppPalette; dark: AppPalette } = {
  light: {
    background: "#FFFFFF",
    surface: "#F7F7F7",
    surfaceElevated: "#FFFFFF",
    surfaceContrast: "#121212",
    border: "#EBEBEB",
    textPrimary: "#121212",
    textSecondary: "#535353",
    textMuted: "#B3B3B3",
    accent: "#1ED760",
    accentMuted: "#E4F7EC",
    tabBarBackground: "#FAFAFA",
    tabBarBorder: "#EAEAEA",
    success: "#1ED760",
    warning: "#F08C2E",
    danger: "#D83A49",
  },
  dark: {
    background: "#121212",
    surface: "#181818",
    surfaceElevated: "#282828",
    surfaceContrast: "#FFFFFF",
    border: "#282828",
    textPrimary: "#FFFFFF",
    textSecondary: "#B3B3B3",
    textMuted: "#777777",
    accent: "#1ED760",
    accentMuted: "#173825",
    tabBarBackground: "#000000",
    tabBarBorder: "#121212",
    success: "#1DB954",
    warning: "#F7AA45",
    danger: "#FF6C7A",
  },
};
