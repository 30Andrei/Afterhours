import { AfterhoursTheme } from "@/constants/Colors";
import React, { Children } from "react";
import { StyleSheet, View, Pressable, Text, TouchableOpacity } from "react-native";

class ButonPrimary extends React.Component {
    stil = StyleSheet.create({
        butonPrimary: {
            backgroundColor: AfterhoursTheme.lime,
            borderRadius: 10,
            paddingHorizontal: 18,
            paddingVertical: 11,
            justifyContent: "center",
            alignItems: "center",
        },

        textButonPrimary: {
            color: AfterhoursTheme.textDark,
            fontSize: 13,
            fontWeight: "900",
            letterSpacing: 0.8,
        }
    });
    
    render() {
        return (
            <TouchableOpacity style={this.stil.butonPrimary} accessibilityRole="button" onPress={this.props.onPress}>
                {this.props.text != null ? <Text style={this.stil.textButonPrimary}>{this.props.text.toUpperCase()}</Text> : ""}
                {this.props.text == null ? <View style={{display: "flex", flexDirection: "row", alignItems: "center", gap: 5}}>{this.props.children}</View> : ""}
            </TouchableOpacity>
        );
    }
}

export {ButonPrimary}