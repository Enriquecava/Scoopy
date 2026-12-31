require "test_helper"

class ProvidersProductTest < ActiveSupport::TestCase
  test "ssn cannot exceed 200 characters" do
    providers_product = ProvidersProduct.new(
      product: products(:one),
      provider: providers(:one),
      ssn: "A" * 201
    )

    assert_not providers_product.valid?
    assert_includes providers_product.errors[:ssn], "is too long (maximum is 200 characters)"
  end
end
