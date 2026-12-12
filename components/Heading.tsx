import { View, Text, StyleSheet } from "react-native";
import React from "react";
import { AfterhoursTheme } from "@/constants/Colors";

class Heading extends React.Component {
    stil = StyleSheet.create({
        heading: {
            paddingHorizontal: 20, 
            marginTop: 4, 
            marginBottom: 14
        },
        titlu: {
            color: AfterhoursTheme.textPrimary,
            fontSize: 28,
            fontWeight: '900',
            letterSpacing: -0.5,
            marginTop: 4,
        },
        subtitlu: {
            color: AfterhoursTheme.textSecondary, 
            fontSize: 13, 
            marginTop: 4,
            textTransform: "none"
        }
    });

    render() {
        return (
            <View style={this.stil.heading}>
                <Text style={this.stil.titlu}>{this.props.titlu.toUpperCase()}</Text>
                {this.props.subtitlu != null ? <Text style={this.stil.subtitlu}>{this.props.subtitlu}</Text> : ""}
            </View>
        );
    }
}

export default Heading;