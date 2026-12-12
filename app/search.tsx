import { GraffitiBackground } from "@/components/home/GraffitiBackground";
import React from "react";
import { Text, View } from "react-native";

class SearchScreen extends React.Component {
    render() {
        return (
            <GraffitiBackground>
                <View>
                    <Text style={{color: "white", fontWeight: "bold"}}>Text aici pagina search</Text>
                </View>
            </GraffitiBackground>
        );
    }
}

export default SearchScreen;
