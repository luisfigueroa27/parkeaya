// Los íconos cargan fuentes nativas; en las pruebas basta un componente simple.
jest.mock('@expo/vector-icons', () => {
  const { Text } = jest.requireActual('react-native');
  const Icon = ({ name }: { name: string }) => <Text>{`icono:${name}`}</Text>;
  return { Ionicons: Icon, MaterialCommunityIcons: Icon };
});
