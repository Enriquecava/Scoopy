require "test_helper"

class ProductVerificationServiceTest < ActiveSupport::TestCase
  test "allows repeated providers when identifiers are different" do
    assert_nothing_raised do
      ProductVerificationService.validate_items!([
        { "provider_id" => 1, "ssn" => "FIRST" },
        { "provider_id" => 1, "ssn" => "SECOND" }
      ])
    end
  end

  test "rejects duplicate provider and identifier pairs after trimming identifiers" do
    error = assert_raises(ArgumentError) do
      ProductVerificationService.validate_items!([
        { "provider_id" => 1, "ssn" => "SAME" },
        { "provider_id" => "1", "ssn" => " SAME " }
      ])
    end

    assert_equal "Duplicate provider_id and ssn pairs are not allowed", error.message
  end

  test "keeps the five item batch limit" do
    error = assert_raises(ArgumentError) do
      ProductVerificationService.validate_items!(Array.new(6) { |index| { "provider_id" => 1, "ssn" => "SSN-#{index}" } })
    end

    assert_equal "Request must include between 1 and 5 items", error.message
  end
end
