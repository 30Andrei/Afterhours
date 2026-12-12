import { AfterhoursTheme } from "@/constants/Colors";
import React, { Children } from "react";
import { StyleSheet, View, Pressable, Text, TouchableOpacity } from "react-native";

class ButonTertiary extends React.Component {
    stil = StyleSheet.create({
        butonTertiary: {
            backgroundColor: AfterhoursTheme.overlayDark,
            borderRadius: 10,
            borderColor: AfterhoursTheme.lime,
            borderWidth: 0.5,
            paddingHorizontal: 18,
            paddingVertical: 11,
            justifyContent: "center",
            alignItems: "center",
        },

        textbutonTertiary: {
            color: AfterhoursTheme.lime,
            fontSize: 13,
            fontWeight: "900",
            letterSpacing: 0.8,
        }
    });
    
    render() {
        return (
            <TouchableOpacity style={this.stil.butonTertiary} accessibilityRole="button" onPress={this.props.onPress}>
                {this.props.text != null ? <Text style={this.stil.textbutonTertiary}>{this.props.text.toUpperCase()}</Text> : ""}
                {this.props.text == null ? <View style={{display: "flex", flexDirection: "row", alignItems: "center", gap: 5}}>{this.props.children}</View> : ""}
            </TouchableOpacity>
        );
    }
}

export {ButonTertiary}