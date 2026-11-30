// swift-tools-version: 6.0
// Pins the OpenAPI generator used by `scripts/generate-api.sh`. Not part of the app build.
import PackageDescription

let package = Package(
  name: "Tools",
  platforms: [.macOS(.v14)],
  dependencies: [
    .package(url: "https://github.com/apple/swift-openapi-generator", exact: "1.14.4")
  ]
)
