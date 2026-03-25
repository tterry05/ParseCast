"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.useColorScheme = void 0;
var react_native_1 = require("react-native");
var useColorScheme = function () {
    var coreScheme = (0, react_native_1.useColorScheme)();
    return coreScheme === 'unspecified' ? 'light' : coreScheme;
};
exports.useColorScheme = useColorScheme;
