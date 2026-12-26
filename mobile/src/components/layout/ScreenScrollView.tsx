import { Platform, ScrollView, StyleSheet, type ScrollViewProps } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

type Props = ScrollViewProps & {
  androidContentStyle?: ScrollViewProps["contentContainerStyle"];
};

// Solo para pantallas sin encabezado ni protección superior externa.
// El borde inferior pertenece a BottomNavigation, fuera del Stack.
export default function ScreenScrollView({ androidContentStyle, ...props }: Props) {
  if (Platform.OS !== "android") return <ScrollView {...props} />;

  const backgroundColor = StyleSheet.flatten(props.style)?.backgroundColor;
  return (
    <SafeAreaView edges={["top"]} style={{ flex: 1, backgroundColor }}>
      <ScrollView
        {...props}
        contentContainerStyle={[props.contentContainerStyle, androidContentStyle]}
      />
    </SafeAreaView>
  );
}
