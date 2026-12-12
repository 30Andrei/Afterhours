import React from "react";
import { Image } from "react-native";

interface LogoHeaderProps {
    width?: number;
    height?: number;
}

function LogoHeader({ width = 100, height = 20 }: LogoHeaderProps) {
    return (
        <Image
            source={require("@/assets/images/logo.png")}
            style={{ width, height }}
        />
    )
}

export { LogoHeader }